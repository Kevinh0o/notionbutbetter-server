import crypto from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(crypto.scrypt)
const SCRYPT = { N: 16_384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }

export class HttpError extends Error {
  constructor (status, message) { super(message); this.status = status }
}

function secret () {
  const value = process.env.APP_SECRET
  if (!value || value.length < 32) throw new HttpError(500, 'The server is not configured: set APP_SECRET to at least 32 random characters')
  return value
}
const derive = label => crypto.createHmac('sha256', secret()).update('nbb-web:' + label).digest()

export const random = (n = 16) => crypto.randomBytes(n).toString('hex')
export const sha256 = data => crypto.createHash('sha256').update(data).digest('hex')
export const safeEqual = (a, b) => {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

// ---- encryption at rest: every stored blob is sealed with AES-256-GCM and bound to its own pathname ----
export function seal (plain, pathname) {
  const nonce = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', derive('data'), nonce)
  cipher.setAAD(Buffer.from(pathname))
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), body])
}
export function unseal (data, pathname) {
  if (data.length < 28) throw new Error('Truncated stored data')
  const decipher = crypto.createDecipheriv('aes-256-gcm', derive('data'), data.subarray(0, 12))
  decipher.setAAD(Buffer.from(pathname))
  decipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()])
}

// ---- passwords: salted scrypt ----
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 256
export function checkPasswordShape (password, what = 'password') {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new HttpError(400, `The ${what} must have ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`)
  }
}
// Stored form: { v, salt, hash }. The salt is random per password and saved next to the hash.
// The password is first HMAC'd with a server-side pepper (derived from APP_SECRET) so a leaked store alone cannot be brute-forced.
const prepare = password => crypto.createHmac('sha256', derive('pepper')).update(password.normalize('NFKC')).digest()
export async function hashPassword (password) {
  const salt = crypto.randomBytes(16)
  const hash = await scrypt(prepare(password), salt, 32, SCRYPT)
  return { v: 2, salt: salt.toString('hex'), hash: hash.toString('hex') }
}
export async function verifyPassword (record, password) {
  if (typeof password !== 'string' || password.length > PASSWORD_MAX) return false
  const actual = await scrypt(prepare(password), Buffer.from(record.salt, 'hex'), 32, SCRYPT)
  return crypto.timingSafeEqual(actual, Buffer.from(record.hash, 'hex'))
}
let dummy
// Keeps the response time of unknown accounts close to that of real ones.
export async function spendPasswordTime (password) {
  dummy ??= await hashPassword('dummy-password-for-timing')
  await verifyPassword(dummy, typeof password === 'string' ? password : '')
}

// ---- JWT (HS256) ----
const b64 = value => Buffer.from(value).toString('base64url')
const sign = data => crypto.createHmac('sha256', derive('jwt')).update(data).digest('base64url')
export function signJwt (claims, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000)
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64(JSON.stringify({ ...claims, iat: now, exp: now + ttlSeconds }))
  return `${head}.${body}.${sign(head + '.' + body)}`
}
export function verifyJwt (token, type) {
  const parts = typeof token === 'string' ? token.split('.') : []
  if (parts.length !== 3) return null
  try {
    const head = JSON.parse(Buffer.from(parts[0], 'base64url').toString())
    if (head.alg !== 'HS256' || head.typ !== 'JWT' || !safeEqual(parts[2], sign(parts[0] + '.' + parts[1]))) return null
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
    if (claims.typ !== type || !Number.isFinite(claims.exp) || claims.exp < Date.now() / 1000) return null
    return claims
  } catch { return null }
}
