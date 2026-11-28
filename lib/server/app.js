import { HttpError } from './crypto.js'
import { register, login, getUser, updateProfile, publicUser, issueSession, sessionCookie, requireUser, SESSION_SECONDS } from './auth.js'
import * as P from './projects.js'

const MAX_BODY = 5 * 1024 * 1024

async function readBody (req) {
  if (req.method === 'GET' || req.method === 'HEAD') return {}
  let body = req.body
  if (body === undefined) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY) throw new HttpError(413, 'The request is too large')
      chunks.push(chunk)
    }
    body = Buffer.concat(chunks).toString('utf8')
  }
  if (Buffer.isBuffer(body)) body = body.toString('utf8')
  if (typeof body === 'string') {
    if (!body) return {}
    try { body = JSON.parse(body) } catch { throw new HttpError(400, 'Invalid JSON') }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid request body')
  return body
}

// Mutating requests must come from this same origin (the session cookie is also SameSite=Strict).
function checkOrigin (req) {
  if (req.method === 'GET' || req.method === 'HEAD') return
  const origin = req.headers.origin
  if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Cross-origin requests are not allowed')
}

const ID = '([a-f0-9]{32})'
const routes = [
  ['POST', /^\/auth\/register$/, async ({ req, body }) => {
    const user = await register(body)
    return { status: 201, json: publicUser(user), cookie: sessionCookie(req, issueSession(user)) }
  }],
  ['POST', /^\/auth\/login$/, async ({ req, body }) => {
    const user = await login(body)
    return { json: publicUser(user), cookie: sessionCookie(req, issueSession(user)) }
  }],
  ['POST', /^\/auth\/logout$/, async ({ req }) => ({ json: { ok: true }, cookie: sessionCookie(req, '', 0) })],
  ['GET', /^\/auth\/me$/, async ({ req }) => ({ json: publicUser(await getUser(requireUser(req).username)) })],
  ['PATCH', /^\/auth\/profile$/, async ({ req, body }) => ({ json: publicUser(await updateProfile(requireUser(req), body)) })],

  ['GET', /^\/projects$/, async ({ req }) => ({ json: { projects: await P.listProjects(requireUser(req)) } })],
  ['POST', /^\/projects$/, async ({ req, body }) => ({ status: 201, json: await P.createProject(requireUser(req), body) })],
  ['POST', /^\/projects\/join$/, async ({ req, body }) => ({ json: await P.joinProject(requireUser(req), body) })],
  ['POST', new RegExp(`^/projects/${ID}/unlock$`), async ({ req, body, m }) => ({ json: await P.unlockProject(requireUser(req), m[1], body) })],
  ['POST', new RegExp(`^/projects/${ID}/hide$`), async ({ req, m }) => { await P.hideProject(requireUser(req), m[1]); return { json: { ok: true } } }],

  ['GET', new RegExp(`^/projects/${ID}/info$`), async ({ req, m }) => ({ json: await P.projectInfo(await P.access(requireUser(req), m[1], req), m[1]) })],
  ['POST', new RegExp(`^/projects/${ID}/pull$`), async ({ req, body, m }) => { await P.access(requireUser(req), m[1], req); return { json: await P.pullUpdates(m[1], body) } }],
  ['POST', new RegExp(`^/projects/${ID}/push$`), async ({ req, body, m }) => { await P.access(requireUser(req), m[1], req); return { json: await P.pushUpdate(m[1], body) } }],
  ['PUT', new RegExp(`^/projects/${ID}/files/([a-f0-9]{64})$`), async ({ req, body, m }) => { await P.access(requireUser(req), m[1], req); return { json: await P.putFile(m[1], m[2], body) } }],
  ['GET', new RegExp(`^/projects/${ID}/files/([a-f0-9]{64})$`), async ({ req, m }) => { await P.access(requireUser(req), m[1], req); return { json: await P.getFile(m[1], m[2]) } }],
  ['POST', new RegExp(`^/projects/${ID}/invites$`), async ({ req, m }) => ({ status: 201, json: await P.createInvite(await P.access(requireUser(req), m[1], req), m[1]) })],
  ['DELETE', new RegExp(`^/projects/${ID}/invites/([a-f0-9]{16})$`), async ({ req, m }) => { await P.revokeInvite(await P.access(requireUser(req), m[1], req), m[1], m[2]); return { json: { ok: true } } }],
  ['DELETE', new RegExp(`^/projects/${ID}/members/${ID}$`), async ({ req, m }) => { await P.removeMember(await P.access(requireUser(req), m[1], req), m[1], m[2]); return { json: { ok: true } } }]
]

export default async function handler (req, res) {
  const send = (status, json, cookie) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.setHeader('x-content-type-options', 'nosniff')
    if (cookie) res.setHeader('set-cookie', cookie)
    res.end(JSON.stringify(json))
  }
  try {
    const path = new URL(req.url, 'http://localhost').pathname.replace(/^\/api/, '') || '/'
    const matches = routes.filter(([, pattern]) => pattern.test(path))
    if (!matches.length) throw new HttpError(404, 'Not found')
    const route = matches.find(([method]) => method === req.method)
    if (!route) throw new HttpError(405, 'Method not allowed')
    checkOrigin(req)
    const result = await route[2]({ req, body: await readBody(req), m: path.match(route[1]) })
    send(result.status || 200, result.json, result.cookie)
  } catch (error) {
    if (error instanceof HttpError) return send(error.status, { error: error.message })
    console.error(error)
    send(500, { error: 'Unexpected server error' })
  }
}
export { SESSION_SECONDS }
