import fs from 'node:fs'
import path from 'node:path'
import { seal, unseal, sha256, HttpError } from './crypto.js'

// Two drivers share one tiny contract: read / write (create-only or ETag-conditional) / list / remove.
// Vercel Blob (private access) is used when BLOB_READ_WRITE_TOKEN is present, otherwise a local folder for development.
export class Conflict extends Error {}

function blobDriver () {
  let sdk
  const load = async () => (sdk ??= await import('@vercel/blob'))
  return {
    async read (pathname) {
      const { get } = await load()
      const result = await get(pathname, { access: 'private', useCache: false })
      if (!result || !result.stream) return null
      return { data: Buffer.from(await new Response(result.stream).arrayBuffer()), etag: result.blob.etag }
    },
    async write (pathname, data, { create = false, etag } = {}) {
      const { put, BlobPreconditionFailedError } = await load()
      try {
        await put(pathname, data, { access: 'private', addRandomSuffix: false, allowOverwrite: !create, contentType: 'application/octet-stream', ...(etag ? { ifMatch: etag } : {}) })
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message)) throw new Conflict(pathname)
        throw error
      }
    },
    async list (prefix) {
      const { list } = await load()
      const out = []
      let cursor
      do {
        const page = await list({ prefix, cursor, limit: 1000 })
        out.push(...page.blobs.map(blob => blob.pathname))
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      return out.sort()
    },
    async remove (pathnames) {
      if (!pathnames.length) return
      const { del } = await load()
      await del(pathnames)
    }
  }
}

export function fileDriver (root) {
  const base = path.resolve(root)
  const file = pathname => {
    const target = path.resolve(base, pathname)
    if (!target.startsWith(base + path.sep)) throw new Error('Invalid pathname')
    return target
  }
  const walk = dir => fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)])
    : []
  return {
    async read (pathname) {
      try { const data = fs.readFileSync(file(pathname)); return { data, etag: sha256(data) } } catch (e) { if (e.code === 'ENOENT') return null; throw e }
    },
    async write (pathname, data, { create = false, etag } = {}) {
      const target = file(pathname)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      if (etag && (!fs.existsSync(target) || sha256(fs.readFileSync(target)) !== etag)) throw new Conflict(pathname)
      try { fs.writeFileSync(target, data, { flag: create ? 'wx' : 'w' }) } catch (e) { if (e.code === 'EEXIST') throw new Conflict(pathname); throw e }
    },
    async list (prefix) {
      return walk(base).map(p => path.relative(base, p).split(path.sep).join('/')).filter(p => p.startsWith(prefix)).sort()
    },
    async remove (pathnames) { for (const p of pathnames) fs.rmSync(file(p), { force: true }) }
  }
}

let driver
export function useDriver (value) { driver = value }
function current () {
  if (driver) return driver
  if (process.env.BLOB_READ_WRITE_TOKEN) return (driver = blobDriver())
  if (process.env.VERCEL) throw new HttpError(500, 'The server is not configured: connect a Vercel Blob store (BLOB_READ_WRITE_TOKEN)')
  return (driver = fileDriver(process.env.NBB_DATA_DIR || '.data'))
}

// Sealed helpers: everything stored is encrypted and bound to its own pathname.
export async function readBin (pathname) {
  const found = await current().read(pathname)
  return found && { data: unseal(found.data, pathname), etag: found.etag }
}
export const writeBin = (pathname, data, options) => current().write(pathname, seal(Buffer.from(data), pathname), options)
export async function readJson (pathname) {
  const found = await readBin(pathname)
  return found && { value: JSON.parse(found.data.toString('utf8')), etag: found.etag }
}
export const writeJson = (pathname, value, options) => writeBin(pathname, JSON.stringify(value), options)
export const list = prefix => current().list(prefix)
export const remove = pathnames => current().remove(pathnames)

// Read-modify-write with optimistic concurrency. `change` receives the current value (or null) and returns the next one.
export async function update (pathname, change, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const found = await readJson(pathname)
    const next = await change(found?.value ?? null)
    try { await writeJson(pathname, next, found ? { etag: found.etag } : { create: true }); return next } catch (e) { if (!(e instanceof Conflict)) throw e }
  }
  throw new HttpError(409, 'The data changed concurrently. Try again')
}
