// Settings tab. The controls are GENERATED from CONFIG_FIELDS (src/lib/config.js).
import React, { useEffect, useState } from 'react'
import { ArrowLeft, Bot, Database, FolderOpen, Languages, Palette, SlidersHorizontal, UserRound, Wrench } from 'lucide-react'
import { A, COLORS, saveProfile } from '../lib/appdata'
import { CONFIG_FIELDS, COLOR_TOKENS, DEFAULT_CONFIG, aiPrompt, configFile } from '../lib/config'
import { useConfig, useForce, useT, useUI } from '../hooks'
import ProjectFile from './ProjectFile'

const SETTINGS_GROUPS = [
  ['set.profile', UserRound], ['sec.appearance', Palette], ['sec.language', Languages],
  ['sec.behavior', SlidersHorizontal], ['pf.title', Database], ['set.advanced', Wrench]
]
const ACCENTS = ['#366d91', '#4a9eff', '#7c6cff', '#e5584f', '#f2994a', '#4caf7d', '#e255a1', '#14b8a6', '#8b8b8b']

function Row ({ label, children }) {
  return <div className="srow"><div className="lbl">{label}</div><div className="ctl">{children}</div></div>
}

function Field ({ f, value, onChange }) {
  const t = useT()
  switch (f.type) {
    case 'select': return <select value={value} onChange={e => onChange(e.target.value)}>{f.options.map(o => <option key={o[0]} value={o[0]}>{o[2] ? o[1] : t(o[1])}</option>)}</select>
    case 'bool': return <button className={'switch' + (value ? ' on' : '')} onClick={() => onChange(!value)} role="switch" aria-checked={value} />
    case 'color': return <input type="color" value={value} onChange={e => onChange(e.target.value)} />
    case 'range': return <><input type="range" min={f.min} max={f.max} step={f.step} value={value} onChange={e => onChange(Number(e.target.value))} /><span className="val">{value}{f.unit}</span></>
    default: return <input className="field" placeholder={f.placeholder ? t(f.placeholder) : ''} value={value} onChange={e => onChange(e.target.value)} />
  }
}

export default function Settings ({ ws, onBack }) {
  const t = useT()
  const ui = useUI()
  const { config, update, reset } = useConfig()
  const force = useForce()
  const profile = A.settings.profile
  const [section, setSection] = useState('set.profile')
  const appearance = ['sec.appearance', 'sec.layout', 'sec.editor']
  const [css, setCss] = useState(config.customCss)
  useEffect(() => setCss(config.customCss), [config.customCss])
  const themeNow = document.documentElement.dataset.theme

  const setProfile = patch => { Object.assign(profile, patch); saveProfile().catch(error => ui.toast(error.message)); ws && ws.updateProfile(); force() }

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label={t('set.title')}>
        {onBack && <button className="back" onClick={onBack}><ArrowLeft />{t('set.back')}</button>}
        {SETTINGS_GROUPS.map(([id, Icon]) => <button key={id} aria-current={id === section} onClick={() => setSection(id)}><Icon />{t(id)}</button>)}
      </nav>
      <section className="settings-panel">
        <h1>{t(section)}</h1>
        {section === 'pf.title' && (ws ? <ProjectFile ws={ws} /> : <div className="card"><p className="dim">{t('web.projectsStored')}</p></div>)}

      {section === 'set.profile' && <div className="card">
        <Row label={t('set.yourName')}><input className="field" maxLength={160} aria-label={t('set.yourName')} value={profile.name} onChange={e => setProfile({ name: e.target.value })} /></Row>
        <Row label={t('set.yourColor')}>
          <div className="swatches">{COLORS.map(c => <button key={c} title={c} aria-label={c} aria-pressed={c === profile.color} className={c === profile.color ? 'on' : ''} style={{ background: c }} onClick={() => setProfile({ color: c })} />)}</div>
        </Row>
      </div>}

      {(section === 'sec.appearance' ? appearance : [section]).filter(sec => CONFIG_FIELDS.some(f => f.section === sec)).map(sec => (
        <div className="card" key={sec}>
          {sec !== section && <h3>{t(sec)}</h3>}
          {CONFIG_FIELDS.filter(f => f.section === sec).map(f => (
            <Row key={f.key} label={t(f.label)}>
              {f.key === 'accentColor' && <div className="swatches">{ACCENTS.map(c => <button key={c} title={c} aria-label={c} aria-pressed={c.toLowerCase() === config.accentColor.toLowerCase()} className={c.toLowerCase() === config.accentColor.toLowerCase() ? 'on' : ''} style={{ background: c }} onClick={() => update({ accentColor: c })} />)}</div>}
              <Field f={f} value={config[f.key]} onChange={v => update({ [f.key]: v })} />
            </Row>
          ))}
        </div>
      ))}

      {section === 'sec.appearance' && <div className="card">
        <h3>{t('set.colors', { theme: t(themeNow === 'dark' ? 'set.themeDark' : 'set.themeLight') })}</h3>
        <div className="dim small" style={{ marginBottom: 8 }}>{t('set.colorsHint')}</div>
        {COLOR_TOKENS.map(tok => {
          const over = (config.colors[themeNow] || {})[tok]
          const cur = over || getComputedStyle(document.documentElement).getPropertyValue('--' + tok).trim()
          const setTok = v => update({ colors: { ...config.colors, [themeNow]: { ...config.colors[themeNow], [tok]: v } } })
          return (
            <Row key={tok} label={<code>{tok}</code>}>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#000000'} onChange={e => setTok(e.target.value)} />
              {over && <button className="btn small" onClick={() => { const c = { ...config.colors[themeNow] }; delete c[tok]; update({ colors: { ...config.colors, [themeNow]: c } }) }}>{t('set.default')}</button>}
            </Row>
          )
        })}
      </div>}

      {section === 'set.advanced' && <div className="card">
        <div className="dim small" style={{ marginBottom: 10 }}>{t('set.advHint')}</div>
        <div className="row" style={{ flexWrap: 'wrap', marginBottom: 14 }}>
          <button className="btn primary" onClick={() => { window.nbb.copy(aiPrompt()).then(() => ui.toast(t('set.aiCopied'))).catch(error => ui.toast(error.message)) }}><Bot size={16} />{t('set.aiPrompt')}</button>
          <button className="btn danger" onClick={() => { if (confirm(t('set.resetConfirm'))) reset() }}>{t('set.reset')}</button>
        </div>
        <div className="lbl" style={{ fontWeight: 500, marginBottom: 6 }}>{t('set.customCss')}</div>
        <textarea className="cssbox" spellCheck={false} value={css} placeholder={'.trow { font-size: 15px }\n.btn { border-radius: 10px }'}
          onChange={e => setCss(e.target.value)} onBlur={() => css !== config.customCss && update({ customCss: css })} />
        <div className="dim small">{t('set.cssHint')}</div>
      <p className="dim small">{t('set.factory', { n: Object.keys(DEFAULT_CONFIG).length })}</p>
      </div>}
      </section>
    </div>
  )
}
