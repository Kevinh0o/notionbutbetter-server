import React, { useState } from 'react'
import { useT } from '../hooks'

export default function UnlockDialog ({ close, name, operation }) {
  const t = useT()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <form onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try { await operation(password); close() } catch (e) { setError(e.message); setBusy(false) }
  }}>
    <h2>{t('home.unlockTitle', { name })}</h2>
    <p className="dim">{t('home.unlockHelp')}</p>
    <input className="field" type="password" maxLength={256} required autoFocus data-ui="unlock-password"
      aria-label={t('home.projectPassword')} value={password} onChange={e => setPassword(e.target.value)} />
    {error && <p role="alert">{error}</p>}
    <div className="row" style={{ marginTop: 12 }}>
      <button className="btn primary" data-ui="confirm-unlock" disabled={busy}>{t('home.unlock')}</button>
      <button type="button" className="btn" onClick={close}>{t('common.close')}</button>
    </div>
  </form>
}
