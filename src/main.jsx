import React from 'react'
import { createRoot } from 'react-dom/client'
import './tokens.css'
import './styles.css'
import './surfaces.css'
import './tasks.css'
import { installWebApi } from './lib/web-api'
import { loadConfig } from './lib/config'
import App from './App'
import { setLanguage } from './lib/i18n'

installWebApi()
// An invitation link (#/join/<code>) is kept until the visitor has signed in.
if (location.hash.startsWith('#/join/')) {
  try { sessionStorage.setItem('nbb.join', location.href.slice(location.href.indexOf('#/join/') + 7)) } catch {}
  history.replaceState(null, '', location.pathname)
}

async function boot () {
  const config = await loadConfig()
  setLanguage(config.language)
  createRoot(document.getElementById('app')).render(<App initialConfig={config} />)
}
boot().catch(error => { document.getElementById('app').textContent = error.message; console.error(error) })
