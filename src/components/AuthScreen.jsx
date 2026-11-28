import React, { useState } from 'react'
import { BookOpen } from 'lucide-react'
import { useT } from '../hooks'

export default function AuthScreen ({ onDone }) {
  const t = useT()
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const register = mode === 'register'
  const submit = async event => {
    event.preventDefault()
    if (busy) return
    setError('')
    if (register && password !== confirm) { setError(t('auth.mismatch')); return }
    setBusy(true)
    try {
      if (register) await window.nbb.auth.register({ username, password, name: name || undefined, inviteCode: code || undefined })
      else await window.nbb.auth.login(username, password)
      await onDone()
    } catch (e) { setError(e.message); setBusy(false) }
  }
  return <main className="auth">
    <form className="auth-card" onSubmit={submit} aria-busy={busy}>
      <div className="home-brand"><span className="workspace-mark"><BookOpen size={18} /></span><strong>NotionButBetter</strong></div>
      <h1>{t(register ? 'auth.createAccount' : 'auth.signIn')}</h1>
      <label><span>{t('auth.username')}</span>
        <input className="field" data-ui="auth-username" autoFocus required minLength={3} maxLength={32} autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} /></label>
      {register && <label><span>{t('auth.displayName')}</span>
        <input className="field" maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>}
      <label><span>{t('auth.password')}</span>
        <input className="field" data-ui="auth-password" type="password" required minLength={register ? 8 : 1} maxLength={256} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      {register && <>
        <label><span>{t('auth.confirm')}</span>
          <input className="field" type="password" required minLength={8} maxLength={256} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
        <label><span>{t('auth.registrationCode')}</span>
          <input className="field" maxLength={256} autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>
      </>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      <button className="btn primary" data-ui="auth-submit" disabled={busy}>{t(register ? 'auth.createAccount' : 'auth.signIn')}</button>
      <button type="button" className="btn" onClick={() => { setMode(register ? 'login' : 'register'); setError('') }}>{t(register ? 'auth.haveAccount' : 'auth.needAccount')}</button>
    </form>
  </main>
}
