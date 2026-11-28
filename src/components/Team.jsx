import React, { useState } from 'react'
import { Copy, Link2, X } from 'lucide-react'
import { Avatar } from './overlays'
import { useT, useUI, useWsEvent } from '../hooks'

const time = value => value ? new Date(value).toLocaleString() : '—'
export default function Team ({ ws, close }) {
  const t = useT()
  const ui = useUI()
  useWsEvent(ws, ['status', 'members'])
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const { team, error } = ws.status
  const project = ws.project.id
  const run = async action => {
    if (busy) return
    setBusy(true)
    try { await action() } catch (e) { ui.toast(e.message) } finally { setBusy(false) }
  }
  if (!team) return null
  const warning = ws.saveError || error
  return <section className="team-panel">
    <header className="team-head"><h2>{t('secure.team')}</h2><button className="tool" title={t('common.close')} aria-label={t('common.close')} onClick={close}><X /></button></header>
    {warning && <p role="alert" className="sync-warning">{warning}</p>}
    <h3>{t('web.members')}</h3>
    {team.members.map(id => {
      const self = id === ws.profile.id
      const name = self ? ws.profile.name : ws.members.get(id)?.name || team.names?.[id] || id.slice(0, 12)
      return <div className="srow" key={id}>
        <span className="team-member" title={team.names?.[id]}><Avatar user={{ name, color: self ? ws.profile.color : ws.members.get(id)?.color }} /><span><strong>{name}</strong><small>{t(id === team.owner ? 'secure.owner' : 'secure.editor')}{team.names?.[id] ? ' · @' + team.names[id] : ''}</small></span></span>
        {team.isOwner && !self && <button className="btn danger small" disabled={busy} onClick={() => {
          if (confirm(t('web.removeConfirm'))) run(() => window.nbb.removeMember(project, id))
        }}>{t('secure.remove')}</button>}
      </div>
    })}
    {team.isOwner && <>
      <h3>{t('web.inviteLinks')}</h3>
      <p className="dim small">{t('web.inviteHelp')}</p>
      <form className="row" onSubmit={event => { event.preventDefault(); run(async () => setLink(await window.nbb.invite(project))) }}>
        <button className="btn primary" data-ui="create-invite" disabled={busy}><Link2 />{t('web.createLink')}</button>
      </form>
      {link && <div className="row" style={{ margin: '8px 0' }}>
        <input className="field" data-ui="invite-link" aria-label={t('web.inviteLinks')} readOnly value={link} onFocus={event => event.target.select()} />
        <button className="btn" onClick={() => run(async () => { await window.nbb.copy(link); ui.toast(t('web.linkCopied')) })}><Copy />{t('web.copyLink')}</button>
      </div>}
      {link && <p className="dim small">{t('web.passwordSeparately')}</p>}
      {team.invites.map(invite => <div className="srow" key={invite.id}>
        <span title={invite.id}>{t('web.expires', { date: time(invite.expiresAt) })}</span>
        <button className="btn small danger" disabled={busy} onClick={() => run(async () => { await window.nbb.revoke(project, invite.id); setLink('') })}>{t('web.revoke')}</button>
      </div>)}
    </>}
    <p className="dim small">{t('secure.lastSaved')}: {time(ws.lastSaved?.at)}</p>
  </section>
}
