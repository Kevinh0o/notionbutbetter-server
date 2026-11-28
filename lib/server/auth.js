import { HttpError, random, safeEqual, hashPassword, verifyPassword, spendPasswordTime, signJwt, verifyJwt, checkPasswordShape } from './crypto.js'
import { readJson, writeJson, update, Conflict } from './store.js'

const USERNAME = /^[a-z0-9][a-z0-9_.-]{2,31}$/
export const SESSION_SECONDS = 7 * 24 * 3600
export const COLORS = ['#ff7a7a', '#ffb86b', '#f6e05e', '#7be0a0', '#6bd6e6', '#7aa7ff', '#c39bff', '#ff8ad8']
const userPath = username => `users/${username}.json`
const lockout = failures => failures >= 5 ? Date.now() + Math.min(30 * 2 ** (failures - 5), 900) * 1000 : 0
const cleanName = (value, fallback) => {
  const name = typeof value === 'string' ? value.trim().slice(0, 60) : ''
  return name || fallback
}

export const publicUser = user => ({ id: user.id, username: user.username, name: user.name, color: user.color })

export async function register ({ username, password, name, inviteCode }) {
  const required = process.env.REGISTRATION_CODE
  if (required && !safeEqual(inviteCode ?? '', required)) throw new HttpError(403, 'A valid registration code is required')
  const login = typeof username === 'string' ? username.trim().toLowerCase() : ''
  if (!USERNAME.test(login)) throw new HttpError(400, 'The username must have 3 to 32 characters: letters, digits, dot, dash or underscore')
  checkPasswordShape(password)
  const id = random(16)
  const user = { id, username: login, name: cleanName(name, login), color: COLORS[parseInt(id.slice(0, 4), 16) % COLORS.length],
    password: await hashPassword(password), createdAt: Date.now(), failures: 0, until: 0 }
  try { await writeJson(userPath(login), user, { create: true }) } catch (e) {
    if (e instanceof Conflict) throw new HttpError(409, 'This username is already taken')
    throw e
  }
  return user
}

export async function login ({ username, password }) {
  const name = typeof username === 'string' ? username.trim().toLowerCase() : ''
  const found = USERNAME.test(name) ? await readJson(userPath(name)) : null
  if (!found) {
    await spendPasswordTime(password)
    throw new HttpError(401, 'Incorrect username or password')
  }
  const user = found.value
  if (user.until > Date.now()) throw new HttpError(429, 'Too many failed sign-in attempts. Try again later')
  if (!await verifyPassword(user.password, password)) {
    await update(userPath(name), current => ({ ...current, failures: (current.failures || 0) + 1, until: lockout((current.failures || 0) + 1) })).catch(() => {})
    throw new HttpError(401, 'Incorrect username or password')
  }
  if (user.failures) await update(userPath(name), current => ({ ...current, failures: 0, until: 0 })).catch(() => {})
  return user
}

export async function updateProfile (user, { name, color }) {
  if (color !== undefined && !(typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color))) throw new HttpError(400, 'Invalid color')
  const next = await update(userPath(user.username), current => ({ ...current, name: cleanName(name, current.name), color: color ?? current.color }))
  return next
}

export async function getUser (username) {
  const found = await readJson(userPath(username))
  if (!found) throw new HttpError(401, 'Sign in again')
  return found.value
}

export const issueSession = user => signJwt({ typ: 'user', sub: user.id, usr: user.username }, SESSION_SECONDS)

function cookies (req) {
  const out = {}
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim()
  }
  return out
}

export function sessionCookie (req, token, maxAge = SESSION_SECONDS) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL
  return `nbb_session=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
}

export function requireUser (req) {
  const header = String(req.headers.authorization || '')
  const token = header.startsWith('Bearer ') ? header.slice(7) : cookies(req).nbb_session
  const claims = verifyJwt(token, 'user')
  if (!claims) throw new HttpError(401, 'Sign in to continue')
  return { id: claims.sub, username: claims.usr }
}
