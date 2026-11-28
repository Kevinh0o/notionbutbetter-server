// Local development: serves public/ and the /api functions on one port, storing data in ./.data
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

process.env.APP_SECRET ??= 'development-only-secret-change-me-0123456789'
const { default: api } = await import('./lib/server/app.js')
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }
const port = Number(process.env.PORT || 3000)
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname.startsWith('/api/')) return api(req, res)
  const root = path.resolve('public')
  const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
  fs.readFile(file, (error, data) => {
    if (error || !file.startsWith(root + path.sep)) { res.statusCode = 404; return res.end('Not found') }
    res.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream')
    res.end(data)
  })
}).listen(port, () => console.log(`NotionButBetter web on http://localhost:${port} (data in ${process.env.NBB_DATA_DIR || '.data'})`))
