// Browser implementation of the `window.nbb` contract used by the UI.
// The desktop build talked to an Electron main process; here everything goes through the serverless API in /api.
const MAX_FILE = 3 * 1024 * 1024
const POLL_VISIBLE = 3000
const POLL_HIDDEN = 15000
const INFO_REFRESH = 30000

const toB64 = bytes => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}
const fromB64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0))
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('')
const safeName = name => String(name || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 200)
const unsupported = () => Promise.reject(new Error('This action is only available in the desktop app'))
const remember = (key, value) => { try { localStorage.setItem(key, value) } catch {} }
const recall = key => { try { return localStorage.getItem(key) } catch { return null } }

async function request (method, path, body, token) {
  const headers = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (token) headers['x-project-token'] = token
  let res
  try {
    res = await fetch('/api' + path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) })
  } catch { throw new Error('Cannot reach the server. Check your connection') }
  let data = null
  try { data = await res.json() } catch {}
  if (!res.ok) {
    if (res.status === 401 && /^Sign in/.test(data?.error || '') && !path.startsWith('/auth/')) window.dispatchEvent(new Event('nbb:signed-out'))
    throw new Error(data?.error || `Request failed (${res.status})`)
  }
  return data
}

const listeners = new Set()
const emit = value => listeners.forEach(callback => callback(value))
let current = null

function statusOf (s) {
  const info = s.info
  return {
    state: s.error ? 'offline' : 'confirmed', online: [], transfers: [], available: [], version: 'web', pending: 0,
    lastSaved: s.lastSaved, lastConfirmed: s.lastSaved?.at ?? null, error: s.error,
    team: { owner: info.owner, isOwner: info.role === 'owner', members: info.members.map(m => m.id), names: Object.fromEntries(info.members.map(m => [m.id, m.username])),
      invites: info.invites || [], audit: [] }
  }
}
const session = id => {
  if (!current || current.id !== id) throw new Error('Project is not open')
  return current
}
async function refreshInfo (s) {
  s.info = await request('GET', `/projects/${s.id}/info`, undefined, s.token)
  s.infoAt = Date.now()
  if (!s.closed) emit({ id: s.id, status: statusOf(s) })
}
async function pull (s) {
  const r = await request('POST', `/projects/${s.id}/pull`, { seen: s.seen, tip: s.tip }, s.token)
  if (r.names) s.seen = [...new Set([...s.seen, ...r.covered])].filter(name => r.names.includes(name))
  s.tip = r.tip
  return { update: r.update ? fromB64(r.update) : null, more: r.more }
}
async function poll (s) {
  if (s.closed) return
  let delay = document.hidden ? POLL_HIDDEN : POLL_VISIBLE
  try {
    const result = await pull(s)
    if (s.closed) return
    if (result.update) emit({ id: s.id, update: result.update })
    if (result.more) delay = 0
    if (Date.now() - s.infoAt > INFO_REFRESH) await refreshInfo(s)
    if (s.error) { s.error = null; emit({ id: s.id, status: statusOf(s) }) }
  } catch (error) {
    if (s.closed) return
    s.error = error.message
    emit({ id: s.id, status: statusOf(s) })
    delay = 10000
  }
  if (!s.closed) s.timer = setTimeout(() => poll(s), delay)
}
window.addEventListener('nbb:signed-out', () => {
  if (!current) return
  current.closed = true
  clearTimeout(current.timer)
  current = null
})
document.addEventListener('visibilitychange', () => {
  if (!current || document.hidden) return
  clearTimeout(current.timer)
  poll(current)
})

async function upload (s, bytes) {
  if (bytes.length > MAX_FILE) throw new Error('Attachments are limited to 3 MB in the web version')
  const hash = hex(await crypto.subtle.digest('SHA-256', bytes))
  await request('PUT', `/projects/${s.id}/files/${hash}`, { data: toB64(bytes) }, s.token)
  return hash
}
const files = new Map()
async function download (s, hash) {
  if (!files.has(hash)) files.set(hash, fromB64((await request('GET', `/projects/${s.id}/files/${hash}`, undefined, s.token)).data))
  return files.get(hash)
}
function storeAttachment (s, page, name, mime, bytes) {
  return upload(s, bytes).then(hash => {
    if (!s.doc) throw new Error('The project is not ready')
    const id = hex(crypto.getRandomValues(new Uint8Array(12)))
    const item = { page, hash, size: bytes.length, name: safeName(name) }
    if (mime) item.mime = mime
    s.doc.transact(() => s.doc.getMap('attachments').set(id, item), 'local-origin')
    return id
  })
}
function pick () {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.onchange = () => resolve(input.files[0] || null)
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}
function saveAs (name, data, type) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' }))
  link.download = safeName(name)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 4000)
  return true
}
function imageType (data) {
  const head = [...data.subarray(0, 12)]
  const ascii = (from, to) => String.fromCharCode(...head.slice(from, to))
  if (head[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png'
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg'
  if (ascii(0, 3) === 'GIF') return 'image/gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return null
}

let profileTimer
const api = {
  auth: {
    me: () => request('GET', '/auth/me'),
    login: (username, password) => request('POST', '/auth/login', { username, password }),
    register: fields => request('POST', '/auth/register', fields),
    logout: () => request('POST', '/auth/logout', {})
  },
  async catalog () {
    const [me, list] = await Promise.all([request('GET', '/auth/me'), request('GET', '/projects')])
    return { settings: { profile: { id: me.id, name: me.name, color: me.color, username: me.username },
      projects: list.projects.map(p => ({ ...p, file: '' })), lastProjectId: null }, legacy: [], configFile: 'Browser storage', projectsDir: '' }
  },
  profile (name, color) {
    clearTimeout(profileTimer)
    profileTimer = setTimeout(() => request('PATCH', '/auth/profile', { name: String(name).trim() || undefined, color }).catch(console.warn), 600)
    return Promise.resolve()
  },
  config: () => Promise.resolve(recall('nbb.config')),
  writeConfig: text => { remember('nbb.config', text); return Promise.resolve() },
  async create (name, password) { return { ...(await request('POST', '/projects', { name, password })), file: '' } },
  async join (link, password) { return { ...(await request('POST', '/projects/join', { link, password })), file: '' } },
  hide: id => request('POST', `/projects/${id}/hide`, {}),
  async open (id, password) {
    if (current) throw new Error('Close the current project before opening another')
    const { token } = await request('POST', `/projects/${id}/unlock`, { password: password ?? '' })
    const s = { id, token, seen: [], tip: null, info: null, infoAt: 0, error: null, lastSaved: null, closed: false, doc: null, timer: null }
    current = s
    try {
      const first = await pull(s)
      await refreshInfo(s)
      s.timer = setTimeout(() => poll(s), first.more ? 0 : POLL_VISIBLE)
      return { update: first.update || undefined, status: statusOf(s) }
    } catch (error) { s.closed = true; current = null; throw error }
  },
  close (id) {
    const s = session(id)
    s.closed = true
    clearTimeout(s.timer)
    current = null
    files.clear()
    return Promise.resolve()
  },
  bind (id, doc) { session(id).doc = doc },
  async update (id, update) {
    const s = session(id)
    const { name } = await request('POST', `/projects/${id}/push`, { update: toB64(update) }, s.token)
    s.seen.push(name)
    s.lastSaved = { at: Date.now(), size: update.length }
    s.error = null
    return statusOf(s)
  },
  presence: () => Promise.resolve(),
  finishClose: () => Promise.resolve(),
  async invite (id) {
    const s = session(id)
    const { code } = await request('POST', `/projects/${id}/invites`, undefined, s.token)
    await refreshInfo(s)
    return `${location.origin}/#/join/${code}`
  },
  async revoke (id, invite) {
    const s = session(id)
    await request('DELETE', `/projects/${id}/invites/${invite}`, undefined, s.token)
    await refreshInfo(s)
  },
  async removeMember (id, member) {
    const s = session(id)
    await request('DELETE', `/projects/${id}/members/${member}`, undefined, s.token)
    await refreshInfo(s)
  },
  decideAdmission: unsupported,
  async attach (id, page) {
    const s = session(id)
    const file = await pick()
    if (!file) return false
    await storeAttachment(s, page, file.name, file.type, new Uint8Array(await file.arrayBuffer()))
    return true
  },
  async addFile (id, name, mime, data) { return storeAttachment(session(id), null, name, mime, new Uint8Array(data)) },
  async previewAttachment (id, attachment) {
    const s = session(id)
    const item = s.doc?.getMap('attachments').get(attachment)
    if (!item) throw new Error('Attachment is unavailable')
    if (item.size > 4 * 1024 * 1024) throw new Error('Image preview is limited to 4 MiB')
    const data = await download(s, item.hash)
    const type = imageType(data)
    if (!type) throw new Error('Unsupported preview format')
    return { type, data }
  },
  async exportAttachment (id, attachment) {
    const s = session(id)
    const item = s.doc?.getMap('attachments').get(attachment)
    if (!item) throw new Error('Attachment is unavailable')
    return saveAs(item.name, await download(s, item.hash), item.mime)
  },
  exportPage: (id, title, extension, content) => Promise.resolve(saveAs(`${safeName(title || 'page')}.${extension}`, content, 'text/plain;charset=utf-8')),
  async copy (text) {
    try { await navigator.clipboard.writeText(text) } catch { throw new Error('Could not copy. Select the text and copy it manually') }
  },
  onWorkspace (callback) { listeners.add(callback); return () => listeners.delete(callback) },
  onClosing: () => () => {},
  revealConfig: unsupported,
  revealProjects: unsupported,
  revealProject: unsupported,
  relocate: unsupported,
  migrate: unsupported,
  recover: unsupported,
  backup: unsupported,
  restore: unsupported
}

export function installWebApi () { window.nbb = api; return api }
