import React, { useState, useEffect, useRef } from 'react'
import { ConfigProvider, UIProvider, useConfig } from './hooks'
import { A, initAppData } from './lib/appdata'
import { Workspace } from './lib/workspace'
import Home from './components/Home'
import AuthScreen from './components/AuthScreen'
import Shell from './components/Shell'
import { t } from './lib/i18n'

function Root () {
  const { config } = useConfig()
  const [ws, setWs] = useState(null)

  const opening = useRef(false)
  const openProject = async (p, isCreator, template, password) => {
    if (opening.current) return null
    opening.current = true
    try {
      const w = new Workspace(p, A.settings.profile)
      await w.init(isCreator, template, password)
      setWs(w)
      return w
    } catch (error) {
      if (p.locked) throw error
      alert(t('err.loadProject', { file: p.file, error: error.message }))
      return null
    } finally { opening.current = false }
  }
  // "← Projects" clears the marker, so the next launch lands on the project list.
  const leave = async () => {
    try {
      await ws.close()
      setWs(null)
    } catch (error) { alert(error.message) }
  }

  // On launch, reopen the last project (once) if enabled.
  const booted = useRef(false)
  useEffect(() => {
    if (booted.current) return
    booted.current = true
    const p = config.reopenLastProject && A.settings.profile.name &&
      A.settings.projects.find(x => x.id === A.settings.lastProjectId)
    if (p && !p.locked) openProject(p, false)
  }, [])

  if (ws) return <Shell key={ws.project.id} ws={ws} onLeave={leave} />
  return <Home onOpen={openProject} />
}

// Signed-out visitors see the login screen; any 401 from the API (or the sign-out button) returns here.
function Gate () {
  const [state, setState] = useState('loading')
  const [epoch, setEpoch] = useState(0)
  const enter = async () => {
    await initAppData()
    setEpoch(value => value + 1)
    setState('ready')
  }
  useEffect(() => {
    window.nbb.auth.me().then(enter, () => setState('auth'))
    const out = () => setState('auth')
    window.addEventListener('nbb:signed-out', out)
    return () => window.removeEventListener('nbb:signed-out', out)
  }, [])
  if (state === 'loading') return null
  if (state === 'auth') return <AuthScreen onDone={enter} />
  return <Root key={epoch} />
}

export default function App ({ initialConfig }) {
  return (
    <ConfigProvider initial={initialConfig}>
      <UIProvider><Gate /></UIProvider>
    </ConfigProvider>
  )
}
