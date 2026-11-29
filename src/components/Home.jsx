import React, { useState } from 'react'
import { ArrowUpRight, BookOpen, FolderOpen, Link2, LogOut, MoreHorizontal, Plus, Settings2 } from 'lucide-react'
import { A, rememberProject, saveProfile } from '../lib/appdata'
import UnlockDialog from './UnlockDialog'
import { useConfig, useForce, useT, useUI } from '../hooks'
import Settings from './Settings'

export const TEMPLATES = ['default', 'gamedev', 'blank'] // labels: tpl.<id>

export default function Home ({ onOpen }) {
  const t = useT()
  const ui = useUI()
  const { config } = useConfig()
  const force = useForce()
  const [showSettings, setShowSettings] = useState(false)
  const [pname, setPname] = useState('')
  const [tpl, setTpl] = useState(config.defaultTemplate)
  const pendingJoin = (() => { try { return sessionStorage.getItem('nbb.join') || '' } catch { return '' } })()
  const [code, setCode] = useState(pendingJoin)
  const [secret, setSecret] = useState('')
  const [confirmSecret, setConfirmSecret] = useState('')
  const [mode, setMode] = useState(pendingJoin ? 'join' : '')
  const [joinPassword, setJoinPassword] = useState('')
  const [recent, setRecent] = useState(() => { try { return JSON.parse(localStorage.getItem('nbb.recentProjects')) || {} } catch { return {} } })
  const [busy, setBusy] = useState(false)
  const profile = A.settings.profile

  if (showSettings) return <Settings onBack={() => setShowSettings(false)} />

  const needName = () => { if (!profile.name.trim()) { ui.toast(t('home.needName')); return true } return false }

  const run = async action => {
    if (needName() || busy) return
    setBusy(true)
    try { await action() } catch (error) { ui.toast(error.message) } finally { setBusy(false) }
  }
  const open = async (p, creator = false, password) => {
    if (!p) return
    rememberProject(p); force()
    let opened
    try {
      opened = await onOpen(p, creator, tpl, password)
    } catch (error) {
      if (error.status !== 423 || password !== undefined) throw error
      ui.openModal(close => <UnlockDialog close={close} name={p.name} operation={async value => {
        if (!await open(p, false, value)) throw new Error(t('err.loadProject', { file: p.file, error: '' }))
      }} />)
      return
    }
    if (opened) {
      p.locked = false
      const next = { ...recent, [p.id]: Date.now() }
      setRecent(next)
      try { localStorage.setItem('nbb.recentProjects', JSON.stringify(next)) } catch {}
    }
  }
  const create = () => run(async () => {
    if (!pname.trim()) { ui.toast(t('home.needProjectName')); return }
    if (secret.length < 8) { ui.toast(t('home.passwordShort')); return }
    if (secret !== confirmSecret) { ui.toast(t('home.passwordMismatch')); return }
    const created = await window.nbb.create(pname.trim(), secret)
    setSecret(''); setConfirmSecret('')
    await open(created, true)
  })
  const join = () => run(async () => {
    const joined = await window.nbb.join(code.trim(), joinPassword)
    try { sessionStorage.removeItem('nbb.join') } catch {}
    setCode(''); setJoinPassword(''); setMode('')
    await open(joined)
  })
  const signOut = async () => {
    try { await window.nbb.auth.logout() } catch {}
    window.dispatchEvent(new Event('nbb:signed-out'))
  }
  const remove = p => {
    if (confirm(t('home.removeConfirm', { name: p.name, file: p.file }))) {
      window.nbb.hide(p.id).then(() => { A.settings.projects = A.settings.projects.filter(x => x !== p); force() }).catch(error => ui.toast(error.message))
    }
  }

  const projects = [...A.settings.projects].sort((a, b) => (recent[b.id] || 0) - (recent[a.id] || 0))
  const projectMenu = (event, project) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    ui.showMenu(bounds.left, bounds.bottom, [
      { label: t('home.remove'), danger: true, run: () => remove(project) }
    ])
  }
  return (
    <div className="home" aria-busy={busy}>
      <aside className="home-nav">
        <div className="home-brand"><span className="workspace-mark"><BookOpen size={18} /></span><strong>NotionButBetter</strong></div>
        <label className="home-profile"><span className="small">{t('home.profile')}</span>
          <input className="field" maxLength={160} placeholder={t('home.namePlaceholder')} value={profile.name}
            onChange={e => { profile.name = e.target.value; saveProfile().catch(error => ui.toast(error.message)); force() }} />
        </label>
        <button className="sideRow" onClick={() => setShowSettings(true)}><Settings2 size={16} />{t('set.title')}</button>
        <button className="sideRow" data-ui="sign-out" onClick={signOut}><LogOut size={16} />{t('auth.signOut')} <span className="dim small">({profile.username})</span></button>
      </aside>
      <main className="home-body">
        <header className="home-header">
          <h1>{t('home.yourProjects')}</h1>
          <div className="row">
            <button className="btn" aria-expanded={mode === 'join'} onClick={() => setMode(mode === 'join' ? '' : 'join')}><Link2 />{t('home.join')}</button>
            <button className="btn primary" data-ui="create-project" aria-expanded={mode === 'create'} onClick={() => setMode(mode === 'create' ? '' : 'create')}><Plus />{t('home.create')}</button>
          </div>
        </header>
        {mode === 'create' && <form className="project-form" onSubmit={event => { event.preventDefault(); create() }}>
          <label><span>{t('home.projectName')}</span><input className="field" autoFocus data-ui="project-name" maxLength={160} required value={pname} onChange={e => setPname(e.target.value)} /></label>
          <label><span>{t('home.projectPassword')}</span><input className="field" type="password" data-ui="project-password" minLength={8} maxLength={256} required autoComplete="new-password" value={secret} onChange={e => setSecret(e.target.value)} /></label>
          <label><span>{t('home.confirmPassword')}</span><input className="field" type="password" data-ui="project-password-confirm" minLength={8} maxLength={256} required autoComplete="new-password" value={confirmSecret} onChange={e => setConfirmSecret(e.target.value)} /></label>
          <p className="dim small">{t('home.passwordHint')}</p>
          <label><span>{t('home.templateHint')}</span><select value={tpl} onChange={e => setTpl(e.target.value)}>{TEMPLATES.map(id => <option key={id} value={id}>{t('tpl.' + id)}</option>)}</select></label>
          <div className="row"><button className="btn primary" data-ui="confirm-create" disabled={busy}>{t('home.create')}</button><button type="button" className="btn" onClick={() => setMode('')}>{t('common.close')}</button></div>
        </form>}
        {mode === 'join' && <form className="project-form" onSubmit={event => { event.preventDefault(); join() }}>
          <label><span>{t('home.joinTitle')}</span><input className="field" data-ui="join-link" autoFocus maxLength={1024} required placeholder="https://…/#/join/…" value={code} onChange={e => setCode(e.target.value)} /></label>
          <label><span>{t('home.projectPassword')}</span><input className="field" data-ui="join-password" type="password" maxLength={256} required autoComplete="off" value={joinPassword} onChange={e => setJoinPassword(e.target.value)} /></label>
          <div className="row"><button className="btn primary" disabled={busy}>{t('home.join')}</button><button type="button" className="btn" onClick={() => setMode('')}>{t('common.close')}</button></div>
        </form>}
        <ul className="home-projects">
          {!projects.length && <li className="empty home-empty"><FolderOpen size={24} /><span>{t('home.noProjects')}</span></li>}
          {projects.map(project => <li className="proj" key={project.id}>
            <button className="project-open" disabled={busy} onClick={() => run(() => open(project))}>
              <FolderOpen size={19} aria-hidden="true" /><span className="nm"><div>{project.name}</div><div className="dim small" title={project.file}>{recent[project.id] ? new Date(recent[project.id]).toLocaleString() : project.file}</div></span><ArrowUpRight size={15} aria-hidden="true" />
            </button>
            <button className="tool" title={t('tree.options')} aria-label={t('tree.options') + ': ' + project.name} onClick={event => projectMenu(event, project)}><MoreHorizontal /></button>
          </li>)}
        </ul>
      </main>
    </div>
  )
}
