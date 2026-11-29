import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import * as Y from 'yjs'

process.env.APP_SECRET = 'test-secret-test-secret-test-secret-123456'
delete process.env.REGISTRATION_CODE
const { default: handler } = await import('../lib/server/app.js')
const { useDriver, fileDriver, list, readBin, readJson, writeJson } = await import('../lib/server/store.js')
const { signJwt } = await import('../lib/server/crypto.js')

let server, base, dir
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nbb-web-'))
  useDriver(fileDriver(dir))
  server = http.createServer(handler)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }) })

// A tiny client with a cookie jar, like a browser tab.
function client () {
  let cookie = ''
  const api = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
    const json = await res.json()
    return { status: res.status, json, headers: res.headers }
  }
  return Object.assign(api, { get cookie () { return cookie } })
}
const ok = async promise => { const r = await promise; assert.ok(r.status < 300, JSON.stringify(r.json)); return r.json }
const PASSWORD = 'correct horse battery'
const textUpdate = text => {
  const doc = new Y.Doc()
  doc.getText('t').insert(0, text)
  return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64')
}
async function signedIn (username) {
  const c = client()
  await ok(c('POST', '/auth/register', { username, password: PASSWORD, name: username }))
  return c
}

async function makeLegacyMember (account, id) {
  const { id: userId } = await ok(account('GET', '/auth/me'))
  const file = `projects/${id}/members/${userId}.json`
  const { value, etag } = await readJson(file)
  delete value.passwordVerified
  await writeJson(file, value, { etag })
}

test('registration validates input, sets an HttpOnly JWT cookie, and rejects duplicates', async () => {
  const c = client()
  assert.equal((await c('POST', '/auth/register', { username: 'a', password: PASSWORD })).status, 400)
  assert.equal((await c('POST', '/auth/register', { username: 'alice', password: 'short' })).status, 400)
  const res = await c('POST', '/auth/register', { username: 'Alice', password: PASSWORD, name: 'Alice A' })
  assert.equal(res.status, 201)
  assert.equal(res.json.username, 'alice')
  assert.equal(res.json.password, undefined)
  const header = res.headers.get('set-cookie')
  assert.match(header, /HttpOnly/)
  assert.match(header, /SameSite=Strict/)
  assert.equal((await client()('POST', '/auth/register', { username: 'alice', password: PASSWORD })).status, 409)
  assert.equal((await c('GET', '/auth/me')).json.name, 'Alice A')
  for (const file of await list('users/')) assert.equal((await fs.promises.readFile(path.join(dir, file))).includes('alice'), false, 'stored data is encrypted')
})

test('login, logout, forged and expired tokens, and lockout after repeated failures', async () => {
  await signedIn('bob')
  const c = client()
  assert.equal((await c('POST', '/auth/login', { username: 'bob', password: 'wrong password' })).status, 401)
  assert.equal((await c('POST', '/auth/login', { username: 'nobody', password: PASSWORD })).status, 401)
  assert.equal((await c('GET', '/auth/me')).status, 401)
  assert.equal((await c('POST', '/auth/login', { username: 'bob', password: PASSWORD })).status, 200)
  assert.equal((await c('GET', '/auth/me')).json.username, 'bob')
  await c('POST', '/auth/logout')
  assert.equal((await c('GET', '/auth/me')).status, 401)
  const forged = client()
  const token = signJwt({ typ: 'user', sub: 'a'.repeat(32), usr: 'bob' }, -10)
  assert.equal((await forged('GET', '/auth/me', null, { authorization: 'Bearer ' + token })).status, 401)
  assert.equal((await forged('GET', '/auth/me', null, { authorization: 'Bearer ' + token.slice(0, -2) + 'xx' })).status, 401)
  const victim = client()
  for (let i = 0; i < 5; i++) await victim('POST', '/auth/login', { username: 'bob', password: 'wrong password' })
  assert.equal((await victim('POST', '/auth/login', { username: 'bob', password: PASSWORD })).status, 429)
})

test('cross-origin writes are refused', async () => {
  const res = await fetch(base + '/auth/register', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ username: 'mallory', password: PASSWORD }) })
  assert.equal(res.status, 403)
})

test('creating a project grants access to the owner account across sign-ins', async () => {
  const owner = await signedIn('carol')
  assert.equal((await owner('POST', '/projects', { name: 'Plan' })).status, 400)
  assert.equal((await owner('POST', '/projects', { name: 'Plan', password: 'short' })).status, 400)
  const project = await ok(owner('POST', '/projects', { name: 'Plan', password: PASSWORD }))
  assert.equal(project.locked, false)
  assert.equal(project.password, undefined)
  assert.deepEqual((await ok(owner('GET', '/projects'))).projects, [project])
  const url = suffix => `/projects/${project.id}/${suffix}`
  assert.equal((await ok(owner('GET', url('info')))).role, 'owner')
  await ok(owner('POST', '/auth/logout'))
  assert.equal((await owner('GET', url('info'))).status, 401)
  const otherDevice = client()
  await ok(otherDevice('POST', '/auth/login', { username: 'carol', password: PASSWORD }))
  assert.equal((await ok(otherDevice('GET', url('info')))).role, 'owner')
  const stranger = await signedIn('dave')
  assert.equal((await stranger('POST', url('unlock'), { password: PASSWORD })).status, 404)
  assert.equal((await stranger('GET', url('info'))).status, 404)
})

test('existing members confirm the password once per project', async () => {
  const owner = await signedIn('legacyowner')
  const first = await ok(owner('POST', '/projects', { name: 'First legacy project', password: PASSWORD }))
  const second = await ok(owner('POST', '/projects', { name: 'Second legacy project', password: PASSWORD }))
  await makeLegacyMember(owner, first.id)
  await makeLegacyMember(owner, second.id)
  const url = suffix => `/projects/${first.id}/${suffix}`
  const listed = await ok(owner('GET', '/projects'))
  assert.ok(listed.projects.every(project => project.locked))
  assert.equal((await owner('GET', url('info'))).status, 423)
  assert.equal((await owner('POST', url('pull'), {})).status, 423)
  assert.equal((await owner('POST', url('unlock'), {})).status, 423)
  assert.equal((await owner('POST', url('unlock'), { password: 'wrong password' })).status, 403)
  assert.equal((await owner('GET', url('info'))).status, 423)
  await Promise.all([
    ok(owner('POST', url('unlock'), { password: PASSWORD })),
    ok(owner('POST', url('unlock'), { password: PASSWORD }))
  ])
  const otherDevice = client()
  await ok(otherDevice('POST', '/auth/login', { username: 'legacyowner', password: PASSWORD }))
  assert.equal((await ok(otherDevice('GET', url('info')))).role, 'owner')
  assert.equal((await ok(otherDevice('GET', '/projects'))).projects.find(project => project.id === first.id).locked, false)
  assert.equal((await otherDevice('GET', `/projects/${second.id}/info`)).status, 423)
})

test('wrong project passwords are throttled', async () => {
  const owner = await signedIn('erin')
  const project = await ok(owner('POST', '/projects', { name: 'Throttle', password: PASSWORD }))
  await makeLegacyMember(owner, project.id)
  for (let i = 0; i < 5; i++) assert.equal((await owner('POST', `/projects/${project.id}/unlock`, { password: 'nope nope nope' })).status, 403)
  assert.equal((await owner('POST', `/projects/${project.id}/unlock`, { password: PASSWORD })).status, 429)
})

test('copy-and-paste invitation links add members only with the project password, and can be revoked', async () => {
  const owner = await signedIn('frank')
  const project = await ok(owner('POST', '/projects', { name: 'Team', password: PASSWORD }))
  const invite = await ok(owner('POST', `/projects/${project.id}/invites`))
  assert.match(invite.code, /^[a-f0-9]{32}\.[a-f0-9]{16}\.[a-f0-9]{48}$/)
  const guest = await signedIn('grace')
  assert.equal((await guest('POST', '/projects/join', { link: 'nonsense', password: PASSWORD })).status, 400)
  const altered = invite.code.slice(0, -1) + (invite.code.endsWith('0') ? '1' : '0')
  assert.equal((await guest('POST', '/projects/join', { link: altered, password: PASSWORD })).status, 400)
  assert.equal((await guest('POST', '/projects/join', { link: `https://app.example/#/join/${invite.code}`, password: 'wrong password' })).status, 403)
  const joined = await ok(guest('POST', '/projects/join', { link: `https://app.example/#/join/${invite.code}`, password: PASSWORD }))
  assert.equal(joined.role, 'editor')
  assert.equal(joined.locked, false)
  const info = await ok(guest('GET', `/projects/${project.id}/info`))
  assert.deepEqual(info.members.map(m => m.username).sort(), ['frank', 'grace'])
  assert.equal(info.invites, undefined)
  assert.equal((await guest('POST', `/projects/${project.id}/invites`)).status, 403)
  // revoked links stop working
  const second = await ok(owner('POST', `/projects/${project.id}/invites`))
  assert.equal((await ok(owner('GET', `/projects/${project.id}/info`))).invites.length, 2)
  await ok(owner('DELETE', `/projects/${project.id}/invites/${second.id}`))
  const late = await signedIn('heidi')
  assert.equal((await late('POST', '/projects/join', { link: second.code, password: PASSWORD })).status, 400)
  // Removing a member closes the project even with a valid account session.
  const guestId = info.members.find(m => m.username === 'grace').id
  await ok(owner('DELETE', `/projects/${project.id}/members/${guestId}`))
  assert.equal((await guest('GET', `/projects/${project.id}/info`)).status, 404)
  assert.equal((await guest('POST', `/projects/${project.id}/unlock`, { password: PASSWORD })).status, 404)
  assert.deepEqual((await ok(guest('GET', '/projects'))).projects, [])
})

test('documents sync between members through the update log, with compaction', async () => {
  const owner = await signedIn('ivan')
  const project = await ok(owner('POST', '/projects', { name: 'Docs', password: PASSWORD }))
  const url = suffix => `/projects/${project.id}/${suffix}`
  assert.equal((await owner('POST', url('push'), { update: Buffer.from([255, 255, 255, 255, 255, 1, 2, 3]).toString('base64') })).status, 400)
  assert.equal((await owner('POST', url('push'), { update: 'not base64!' })).status, 400)
  const first = await ok(owner('POST', url('pull'), { seen: [], tip: null }))
  assert.equal(first.update, null)
  await ok(owner('POST', url('push'), { update: textUpdate('hello') }))
  const doc = new Y.Doc()
  let state = { seen: [], tip: first.tip }
  const sync = async () => {
    const r = await ok(owner('POST', url('pull'), state))
    if (r.update) Y.applyUpdate(doc, Buffer.from(r.update, 'base64'))
    if (r.names) state.seen = [...new Set([...state.seen, ...r.covered])].filter(n => r.names.includes(n))
    state.tip = r.tip
    return r
  }
  await sync()
  assert.equal(doc.getText('t').toString(), 'hello')
  assert.equal((await sync()).update, null, 'unchanged tip needs no listing')
  for (let i = 0; i < 70; i++) {
    const peer = new Y.Doc()
    peer.getText('p' + i).insert(0, 'x' + i)
    await ok(owner('POST', url('push'), { update: Buffer.from(Y.encodeStateAsUpdate(peer)).toString('base64') }))
  }
  await sync()
  assert.equal(doc.getText('p69').toString(), 'x69')
  assert.equal((await list(`projects/${project.id}/updates/`)).length, 1, 'log compacted into a single blob')
  // a brand new device reads the compacted state from scratch
  const fresh = new Y.Doc()
  const full = await ok(owner('POST', url('pull'), { seen: [], tip: null }))
  Y.applyUpdate(fresh, Buffer.from(full.update, 'base64'))
  assert.equal(fresh.getText('p3').toString(), 'x3')
  assert.equal(fresh.getText('t').toString(), 'hello')
})

test('attachments are verified against their hash and stored encrypted', async () => {
  const owner = await signedIn('judy')
  const project = await ok(owner('POST', '/projects', { name: 'Files', password: PASSWORD }))
  const bytes = Buffer.from('secret attachment body')
  const hash = crypto.createHash('sha256').update(bytes).digest('hex')
  const url = `/projects/${project.id}/files/${hash}`
  assert.equal((await owner('PUT', url, { data: Buffer.from('other').toString('base64') })).status, 400)
  await ok(owner('PUT', url, { data: bytes.toString('base64') }))
  await ok(owner('PUT', url, { data: bytes.toString('base64') }))
  assert.equal(Buffer.from((await ok(owner('GET', url))).data, 'base64').toString(), 'secret attachment body')
  const stored = fs.readFileSync(path.join(dir, `projects/${project.id}/files/${hash}.bin`))
  assert.equal(stored.includes(bytes), false)
  assert.ok(await readBin(`projects/${project.id}/files/${hash}.bin`))
})

test('passwords are stored as a per-password random salt plus a peppered scrypt hash', async () => {
  await signedIn('kate1')
  await signedIn('kate2')
  const read = async name => (await readBin(`users/${name}.json`)).data.toString()
  const a = JSON.parse(await read('kate1')).password
  const b = JSON.parse(await read('kate2')).password
  assert.equal(a.v, 2)
  assert.match(a.salt, /^[a-f0-9]{32}$/)
  assert.match(a.hash, /^[a-f0-9]{64}$/)
  assert.notEqual(a.salt, b.salt)
  assert.notEqual(a.hash, b.hash, 'same password, different salt, different hash')
  assert.equal((await read('kate1')).includes(PASSWORD), false)
})
