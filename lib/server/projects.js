import * as Y from 'yjs'
import { HttpError, random, sha256, safeEqual, hashPassword, verifyPassword, checkPasswordShape } from './crypto.js'
import { readJson, writeJson, readBin, writeBin, update, list, remove, Conflict } from './store.js'

const INVITE_SECONDS = 7 * 24 * 3600
export const MAX_UPDATE = 3 * 1024 * 1024
export const MAX_FILE = 3 * 1024 * 1024
const COMPACT_AFTER = 60
const HEX = (n, value) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)

const metaPath = id => `projects/${id}/meta.json`
const memberPath = (id, user) => `projects/${id}/members/${user}.json`
const membershipPath = (user, id) => `memberships/${user}/${id}.json`
const invitePath = (id, invite) => `projects/${id}/invites/${invite}.json`
const attemptsPath = (id, user) => `projects/${id}/attempts/${user}.json`
const tipPath = id => `projects/${id}/tip.json`
const updatesPrefix = id => `projects/${id}/updates/`

function decode (value, max, what) {
  if (typeof value !== 'string' || value.length > Math.ceil(max / 3) * 4 + 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new HttpError(400, `Invalid ${what}`)
  const data = Buffer.from(value, 'base64')
  if (!data.length || data.length > max) throw new HttpError(400, `Invalid ${what} size`)
  return data
}

const wellFormed = data => { try { Y.mergeUpdates([data]); return true } catch { return false } }
const summary = (meta, member) => ({ id: meta.id, name: meta.name, owner: meta.owner, role: member.role, locked: !member.passwordVerified })
const lockError = () => new HttpError(423, 'The project is locked. Enter its password')

async function loadMeta (id) {
  if (!HEX(32, id)) throw new HttpError(404, 'Project not found')
  const found = await readJson(metaPath(id))
  if (!found) throw new HttpError(404, 'Project not found')
  return found.value
}
async function requireMember (id, userId) {
  const found = HEX(32, id) ? await readJson(memberPath(id, userId)) : null
  if (!found) throw new HttpError(404, 'Project not found')
  return found.value
}

// Counts wrong project passwords per user and project; five in a row cause a growing cool-down.
async function guardPassword (id, userId, check) {
  const file = attemptsPath(id, userId)
  const found = await readJson(file)
  const state = found?.value || { failures: 0, until: 0 }
  if (state.until > Date.now()) throw new HttpError(429, 'Too many incorrect passwords. Try again in a few seconds')
  if (await check()) {
    if (state.failures) await writeJson(file, { failures: 0, until: 0 }, { etag: found.etag }).catch(() => {})
    return
  }
  const failures = state.failures + 1
  const until = failures >= 5 ? Date.now() + Math.min(30 * 2 ** (failures - 5), 900) * 1000 : 0
  await writeJson(file, { failures, until }, found ? { etag: found.etag } : { create: true }).catch(() => {})
  throw new HttpError(403, 'Incorrect project password')
}

export async function createProject (user, { name, password }) {
  const title = typeof name === 'string' ? name.trim() : ''
  if (!title || title.length > 160) throw new HttpError(400, 'Give the project a name of up to 160 characters')
  checkPasswordShape(password, 'project password')
  const meta = { id: random(16), name: title, owner: user.id, password: await hashPassword(password), createdAt: Date.now() }
  const member = { id: user.id, username: user.username, role: 'owner', joinedAt: Date.now(), passwordVerified: true }
  await writeJson(metaPath(meta.id), meta, { create: true })
  await writeJson(memberPath(meta.id, user.id), member, { create: true })
  await writeJson(membershipPath(user.id, meta.id), { id: meta.id, name: title, owner: user.id, role: 'owner' }, { create: true })
  return summary(meta, member)
}

export async function listProjects (user) {
  const names = await list(`memberships/${user.id}/`)
  const items = await Promise.all(names.map(async name => {
    const item = (await readJson(name))?.value
    if (!item || item.hidden) return null
    const member = (await readJson(memberPath(item.id, user.id)))?.value
    return member ? summary(item, member) : null
  }))
  return items.filter(Boolean)
}

export async function hideProject (user, id) {
  await requireMember(id, user.id)
  await update(membershipPath(user.id, id), current => ({ ...current, hidden: true }))
}

export async function unlockProject (user, id, { password }) {
  const member = await requireMember(id, user.id)
  if (member.passwordVerified) return { locked: false }
  if (typeof password !== 'string' || !password) throw lockError()
  const meta = await loadMeta(id)
  await guardPassword(id, user.id, () => verifyPassword(meta.password, password))
  await update(memberPath(id, user.id), current => {
    if (!current) throw new HttpError(404, 'Project not found')
    return { ...current, passwordVerified: true }
  })
  return { locked: false }
}

export function parseInvite (link) {
  const text = typeof link === 'string' ? link.trim() : ''
  const code = text.includes('/join/') ? text.slice(text.lastIndexOf('/join/') + 6) : text
  const [id, invite, secret, extra] = code.split('.')
  if (!HEX(32, id) || !HEX(16, invite) || !HEX(48, secret) || extra !== undefined) throw new HttpError(400, 'This is not a valid invitation link')
  return { id, invite, secret }
}

export async function joinProject (user, { link, password }) {
  const { id, invite, secret } = parseInvite(link)
  const bad = new HttpError(400, 'The invitation is invalid, expired or was revoked')
  const meta = (await readJson(metaPath(id)))?.value
  const found = meta && (await readJson(invitePath(id, invite)))?.value
  if (!found || found.revoked || found.expiresAt < Date.now() || !safeEqual(sha256(secret), found.hash)) throw bad
  await guardPassword(id, user.id, () => verifyPassword(meta.password, password))
  const member = await update(memberPath(id, user.id), current => ({
    ...(current || { id: user.id, username: user.username, role: 'editor', joinedAt: Date.now() }),
    passwordVerified: true
  }))
  await writeJson(membershipPath(user.id, id), { id, name: meta.name, owner: meta.owner, role: member.role })
  return summary(meta, member)
}

// ---------- project access: a signed-in member who confirmed the password once ----------
export async function access (user, id) {
  const member = await requireMember(id, user.id)
  if (!member.passwordVerified) throw lockError()
  return { user, member }
}
const requireOwner = ({ member }) => { if (member.role !== 'owner') throw new HttpError(403, 'Only the project owner can do this') }

export async function projectInfo (ctx, id) {
  const meta = await loadMeta(id)
  const members = await Promise.all((await list(`projects/${id}/members/`)).map(async name => (await readJson(name))?.value))
  const out = { id, name: meta.name, owner: meta.owner, role: ctx.member.role, members: members.filter(Boolean).map(m => ({ id: m.id, username: m.username, role: m.role })) }
  if (ctx.member.role === 'owner') {
    const invites = await Promise.all((await list(`projects/${id}/invites/`)).map(async name => (await readJson(name))?.value))
    out.invites = invites.filter(i => i && !i.revoked && i.expiresAt > Date.now()).map(i => ({ id: i.id, createdAt: i.createdAt, expiresAt: i.expiresAt }))
  }
  return out
}

export async function createInvite (ctx, id) {
  requireOwner(ctx)
  const invite = random(8)
  const secret = random(24)
  const record = { id: invite, hash: sha256(secret), createdAt: Date.now(), expiresAt: Date.now() + INVITE_SECONDS * 1000, by: ctx.user.id }
  await writeJson(invitePath(id, invite), record, { create: true })
  return { id: invite, code: `${id}.${invite}.${secret}`, expiresAt: record.expiresAt }
}

export async function revokeInvite (ctx, id, invite) {
  requireOwner(ctx)
  if (!HEX(16, invite)) throw new HttpError(400, 'Invalid invitation')
  await update(invitePath(id, invite), current => { if (!current) throw new HttpError(404, 'Invitation not found'); return { ...current, revoked: true } })
}

export async function removeMember (ctx, id, userId) {
  requireOwner(ctx)
  if (!HEX(32, userId) || userId === ctx.user.id) throw new HttpError(400, 'The owner cannot be removed')
  await remove([memberPath(id, userId), membershipPath(userId, id)])
}

// ---------- document sync: an append-only log of encrypted Yjs updates ----------
export async function pushUpdate (id, { update: encoded }) {
  const data = decode(encoded, MAX_UPDATE, 'update')
  try { Y.applyUpdate(new Y.Doc(), data); Y.mergeUpdates([data]) } catch { throw new HttpError(400, 'The update is not a valid document update') }
  const name = `${updatesPrefix(id)}${String(Date.now()).padStart(13, '0')}-${random(4)}.bin`
  await writeBin(name, data, { create: true })
  await writeJson(tipPath(id), { tip: name })
  return { name }
}

export async function pullUpdates (id, { seen = [], tip = null }) {
  const stored = (await readJson(tipPath(id)))?.value.tip ?? ''
  if (tip !== null && tip === stored) return { tip: stored, update: null, covered: [], names: null }
  if (!Array.isArray(seen) || seen.length > 5000) throw new HttpError(400, 'Invalid sync state')
  const names = await list(updatesPrefix(id))
  const known = new Set(seen)
  const fresh = names.filter(name => !known.has(name))
  const parts = []
  const covered = []
  let size = 0
  let more = false
  for (let i = 0; i < fresh.length; i += 8) {
    const batch = await Promise.all(fresh.slice(i, i + 8).map(async name => [name, await readBin(name)]))
    for (const [name, found] of batch) {
      if (!found || !wellFormed(found.data)) continue
      if (parts.length && size + found.data.length > MAX_UPDATE) { more = true; continue }
      parts.push(found.data); covered.push(name); size += found.data.length
    }
  }
  let live = names
  if (!more && names.length > COMPACT_AFTER) live = await compact(id, names, covered)
  return { tip: more ? null : stored, update: parts.length ? Buffer.from(Y.mergeUpdates(parts)).toString('base64') : null, covered, names: live, more }
}

// Merges every listed update into one blob, written before the originals are removed, so concurrent readers never lose data.
async function compact (id, names, covered) {
  const all = []
  for (let i = 0; i < names.length; i += 8) {
    const batch = await Promise.all(names.slice(i, i + 8).map(async name => (await readBin(name))?.data))
    all.push(...batch.filter(data => data && wellFormed(data)))
  }
  const merged = Y.mergeUpdates(all)
  if (merged.length > MAX_UPDATE) return names
  const name = `${updatesPrefix(id)}${String(Date.now()).padStart(13, '0')}-${random(4)}-c.bin`
  try {
    await writeBin(name, merged, { create: true })
    await remove(names).catch(() => {})
  } catch { return names }
  covered.push(name)
  return [name]
}

export async function putFile (id, hash, { data }) {
  if (!HEX(64, hash)) throw new HttpError(400, 'Invalid file hash')
  const bytes = decode(data, MAX_FILE, 'file')
  if (sha256(bytes) !== hash) throw new HttpError(400, 'The file content does not match its hash')
  try { await writeBin(`projects/${id}/files/${hash}.bin`, bytes, { create: true }) } catch (e) { if (!(e instanceof Conflict)) throw e }
  return { hash }
}

export async function getFile (id, hash) {
  if (!HEX(64, hash)) throw new HttpError(400, 'Invalid file hash')
  const found = await readBin(`projects/${id}/files/${hash}.bin`)
  if (!found) throw new HttpError(404, 'File not found')
  return { data: found.data.toString('base64') }
}
