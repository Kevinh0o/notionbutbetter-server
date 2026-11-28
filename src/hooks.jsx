// Shared contexts and hooks: Config (live config.json), UI (menus, modals, toast), i18n and Yjs subscriptions.
import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react'
import { applyConfig, loadConfig, parseConfigText, writeConfig, DEFAULT_CONFIG } from './lib/config'
import { Menu, Modal } from './components/overlays'
import { setLanguage, t } from './lib/i18n'

// ---------- re-render when something in Yjs / the Workspace changes ----------
export function useForce () { return useReducer(x => x + 1, 0)[1] }

// re-render (small debounce) when the Workspace emits one of the events
export function useWsEvent (ws, events) {
  const force = useForce()
  useEffect(() => {
    let t = null
    const f = () => { if (t) return; t = setTimeout(() => { t = null; force() }, 30) }
    events.forEach(e => ws.on(e, f))
    return () => { clearTimeout(t); events.forEach(e => ws.off(e, f)) }
  }, [ws])
}

// re-render when a Yjs type (Map/Array/Text) changes (deep)
export function useYDeep (type, immediate = false) {
  const force = useForce()
  useEffect(() => {
    if (!type) return
    let t = null
    const f = () => { if (immediate) return force(); if (t) return; t = setTimeout(() => { t = null; force() }, 30) }
    type.observeDeep(f)
    return () => { clearTimeout(t); type.unobserveDeep(f) }
  }, [type])
}

// ---------- Config ----------
const ConfigCtx = createContext(null)
export const useConfig = () => useContext(ConfigCtx)

export function ConfigProvider ({ initial, children }) {
  const [config, setConfig] = useState(initial)
  setLanguage(config.language) // idempotent; must run before children render
  const lastText = useRef('')
  const current = useRef(initial)
  const writes = useRef(Promise.resolve())
  useEffect(() => { applyConfig(config) }, [config])
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const f = () => applyConfig(config)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [config])

  useEffect(() => {
    let active = true
    let reading = false
    const refresh = async () => {
      if (reading) return
      reading = true
      try {
        await writes.current
        const text = await window.nbb.config()
        if (active && text !== null && text !== lastText.current) {
          current.current = parseConfigText(text)
          lastText.current = text
          setConfig(current.current)
        }
      } catch (error) { console.warn(error.message) } finally { reading = false }
    }
    const timer = setInterval(refresh, 1000)
    return () => { active = false; clearInterval(timer) }
  }, [])

  const persist = useCallback(next => {
    current.current = next
    setConfig(next)
    writes.current = writes.current.then(async () => { lastText.current = await writeConfig(next) }).catch(console.error)
  }, [])
  const update = useCallback(patch => persist({ ...current.current, ...patch }), [persist])
  const reset = useCallback(() => persist(JSON.parse(JSON.stringify(DEFAULT_CONFIG))), [persist])
  return <ConfigCtx.Provider value={{ config, update, reset, reload: () => loadConfig().then(next => { current.current = next; setConfig(next) }).catch(console.error) }}>{children}</ConfigCtx.Provider>
}

// ---------- i18n: components that call useT() re-render when the language changes ----------
export function useT () { useConfig(); return t }

// ---------- UI: menu, modal, toast ----------
const UICtx = createContext(null)
export const useUI = () => useContext(UICtx)

export function UIProvider ({ children }) {
  const [menu, setMenu] = useState(null)
  const [modals, setModals] = useState([])
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef()
  const idRef = useRef(0)

  const api = useRef({}).current
  api.showMenu = (x, y, items, extra) => setMenu({ x, y, items, extra })
  api.closeMenu = () => setMenu(null)
  api.toast = msg => { setToastMsg(msg); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToastMsg(''), 2400) }
  // render: (close) => JSX
  api.openModal = render => {
    const id = ++idRef.current
    const trigger = document.activeElement
    setModals(m => [...m, { id, render, trigger }])
    return () => setModals(m => m.filter(x => x.id !== id))
  }
  return (
    <UICtx.Provider value={api}>
      {children}
      {menu && <Menu {...menu} onClose={() => setMenu(null)} />}
      {modals.map((m, index) => <Modal key={m.id} trigger={m.trigger} active={index === modals.length - 1} onClose={() => setModals(ms => ms.filter(x => x.id !== m.id))}>{close => m.render(close)}</Modal>)}
      <div id="toast" role="status" className={toastMsg ? 'show' : ''}>{toastMsg}</div>
    </UICtx.Provider>
  )
}
