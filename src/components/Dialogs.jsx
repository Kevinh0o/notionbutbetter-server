import NodeIcon from './NodeIcon'
// Modal dialogs: search (Ctrl+K), templates, trash, cover, move, history, import/export, discussion, help, quick links.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { BookCopy, ChevronRight, Download, FilePlus2, Search, Trash2, Undo2, Upload, X } from 'lucide-react'
import { useT, useUI, useWsEvent } from '../hooks'
import { COVERS, importNotionZip, importTextFile, pageToHtml, pageToJson, pageToMarkdown, searchPages } from '../lib/content'

export function DlgHead ({ title, close }) {
  const t = useT()
  return (
    <div className="dlgHead">
      <h2>{title}</h2>
      <button className="tool" title={t('common.close')} onClick={close}><X size={18} /></button>
    </div>
  )
}

function Row ({ node, onClick, extra }) {
  const t = useT()
  return (
    <button className="result" onClick={onClick}>
      <span className="ri"><NodeIcon node={node} /></span>
      <span className="rt">{node.title || t('common.untitled')}</span>
      {extra || <ChevronRight size={14} />}
    </button>
  )
}

// ---------- Ctrl+K ----------
export function SearchDialog ({ ws, close, select, commands }) {
  const t = useT()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const cmd = q.startsWith('>')
  const cmds = cmd ? commands.filter(c => c.label.toLowerCase().includes(q.slice(1).trim().toLowerCase())) : []
  const results = useMemo(() => (cmd ? [] : searchPages(ws, q)), [q])
  const total = cmd ? cmds.length : results.length
  const run = i => {
    if (cmd) { const c = cmds[i]; if (c) { close(); c.run() } } else { const r = results[i]; if (r) { close(); select(r.node.id) } }
  }
  return <>
    <DlgHead title={t('search.title')} close={close} />
    <div className="searchBox">
      <Search size={18} />
      <input autoFocus placeholder={t('search.placeholder')} value={q} onChange={e => { setQ(e.target.value); setSel(0) }}
        onKeyDown={e => {
          if (e.key === 'Enter') run(sel)
          else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(total - 1, s + 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)) }
        }} />
    </div>
    <div className="results">
      {cmd && cmds.map((c, i) => <button key={c.label} className={'result' + (i === sel ? ' chosen' : '')} onClick={() => run(i)}>{c.label}</button>)}
      {!cmd && results.map((r, i) => (
        <button key={r.node.id} className={'result' + (i === sel ? ' chosen' : '')} onClick={() => run(i)}>
          <span className="ri"><NodeIcon node={r.node} /></span>
          <span className="rt">{r.node.title || t('common.untitled')}{r.snippet && <small className="snip"> — {r.snippet}</small>}</span>
        </button>
      ))}
      {!total && <p className="dim">{t('search.none')}</p>}
    </div>
  </>
}

// ---------- templates ----------
export function TemplatesDialog ({ ws, close, select, onNew }) {
  const t = useT()
  const list = ws.allNodes().filter(n => n.template && !n.trashed)
  return <>
    <DlgHead title={t('tpl.title')} close={close} />
    {list.map(n => (
      <Row key={n.id} node={n} extra={<BookCopy size={16} />} onClick={() => { const id = ws.duplicateNode(n.id, n.parent, ''); ws.setNode(id, 'title', n.title); close(); select(id) }} />
    ))}
    {!list.length && <p className="dim">{t('tpl.empty')}</p>}
    <button className="result" onClick={() => { close(); onNew() }}><FilePlus2 size={17} /> {t('tpl.newBlank')}</button>
  </>
}

// ---------- trash ----------
export function TrashDialog ({ ws, close }) {
  const t = useT()
  const ui = useUI()
  useWsEvent(ws, ['tree'])
  const list = ws.trashed().filter(n => !n.parent || !ws.nodeData(n.parent) || !ws.nodeData(n.parent).trashed)
  return <>
    <DlgHead title={t('trash.title')} close={close} />
    {!list.length && <p className="dim">{t('trash.empty')}</p>}
    {list.map(n => <Row key={n.id} node={n} extra={<Undo2 size={15} />} onClick={() => { ws.restoreNode(n.id); ui.toast(t('trash.restored')) }} />)}
  </>
}

// ---------- cover ----------
export function CoverDialog ({ ws, id, close }) {
  const t = useT()
  const ui = useUI()
  const set = v => { ws.setNode(id, 'cover', v); close() }
  return <>
    <DlgHead title={t('cover.title')} close={close} />
    <div className="coverChoices">
      {Object.keys(COVERS).map(k => <button key={k} title={k} style={{ backgroundImage: COVERS[k] }} onClick={() => set(k)} />)}
    </div>
    <label className="result fileBtn"><Upload size={16} /> {t('cover.upload')}
      <input type="file" accept="image/*" onChange={async e => {
        const f = e.target.files[0]; if (!f) return
        if (f.size > 4 * 1024 * 1024) { ui.toast(t('cover.tooBig')); return }
        try { set('file:' + await ws.addFile(f.name, f.type, new Uint8Array(await f.arrayBuffer()))) } catch (e) { ui.toast(e.message) }
      }} />
    </label>
    <button className="result" onClick={() => set('')}><Trash2 size={16} /> {t('cover.remove')}</button>
  </>
}

// ---------- move / link picker ----------
export function PagePicker ({ ws, title, close, onPick, exclude, rootOption }) {
  const t = useT()
  const [q, setQ] = useState('')
  const list = ws.allNodes().filter(n => !n.trashed && ws.isVisible(n.id) && n.type !== 'board' && !(exclude && (n.id === exclude || ws.isDescendant(n.id, exclude))) && (n.title || '').toLowerCase().includes(q.toLowerCase()))
  return <>
    <DlgHead title={title} close={close} />
    <div className="searchBox"><Search size={18} /><input autoFocus placeholder={t('search.placeholder')} value={q} onChange={e => setQ(e.target.value)} /></div>
    <div className="results">
      {rootOption && <button className="result" onClick={() => { close(); onPick(null) }}>{t('move.root')}</button>}
      {list.map(n => <Row key={n.id} node={n} onClick={() => { close(); onPick(n.id) }} />)}
      {!list.length && <p className="dim">{t('search.none')}</p>}
    </div>
  </>
}

// ---------- history ----------
export function HistoryDialog ({ ws, id, close, select }) {
  const t = useT()
  const h = ws.history(id).toArray().reverse()
  return <>
    <DlgHead title={t('hist.title')} close={close} />
    {!h.length && <p className="dim">{t('hist.empty')}</p>}
    {h.map(e => (
      <button key={e.at} className="result" onClick={() => { const nid = ws.restoreSnapshot(id, e); close(); select(nid) }}>
        <Undo2 size={16} /> {new Date(e.at).toLocaleString()} · {e.author || '—'} · {t('hist.restore')}
      </button>
    ))}
  </>
}

// ---------- import / export ----------
export function ImportExportDialog ({ ws, id, close, select }) {
  const t = useT()
  const ui = useUI()
  const n = id && ws.nodeData(id)
  const isPage = n && n.type === 'page'
  const exp = async ext => {
    const content = { md: pageToMarkdown, html: pageToHtml, json: pageToJson }[ext](ws, id)
    try { await window.nbb.exportPage(ws.project.id, n.title || 'page', ext, content) } catch (e) { ui.toast(e.message) }
  }
  const imp = async file => {
    try {
      const parent = n ? (n.type === 'database' ? n.id : n.id) : null
      const count = /\.zip$/i.test(file.name) ? await importNotionZip(ws, file, parent) : await importTextFile(ws, file, parent)
      ui.toast(t('imp.done', { n: count })); close()
    } catch (e) { ui.toast(t('imp.fail', { error: e.message })) }
  }
  return <>
    <DlgHead title={t('ie.title')} close={close} />
    {isPage && ['md', 'html', 'json'].map(ext => <button key={ext} className="result" onClick={() => exp(ext)}><Download size={17} /> {t('ie.export', { fmt: ext.toUpperCase() })}</button>)}
    <label className="result fileBtn"><Upload size={17} /> {t('ie.import')}
      <input type="file" accept=".md,.markdown,.json,.zip" onChange={e => e.target.files[0] && imp(e.target.files[0])} />
    </label>
    <p className="dim small">{t('ie.importHint')}</p>
  </>
}

// ---------- discussion: backlinks + comments ----------
export function DiscussionDialog ({ ws, id, close, select }) {
  const t = useT()
  useWsEvent(ws, ['change'])
  const [body, setBody] = useState('')
  const back = ws.backlinks(id)
  const comments = ws.pageComments(id)
  return <>
    <DlgHead title={t('disc.title')} close={close} />
    <h3>{t('disc.links')}</h3>
    {back.map(n => <Row key={n.id} node={n} onClick={() => { close(); select(n.id) }} />)}
    {!back.length && <small className="dim">{t('disc.noLinks')}</small>}
    <h3>{t('disc.comments')}</h3>
    {comments.map(c => (
      <article key={c.id} className={'comment' + (c.resolved ? ' resolved' : '')}>
        <strong>{c.author}</strong> <small className="dim">{new Date(c.at).toLocaleString()}</small>
        <p>{c.body}</p>
        <button className="btn small" onClick={() => ws.resolveComment(c.id, !c.resolved)}>{c.resolved ? t('disc.reopen') : t('disc.resolve')}</button>
      </article>
    ))}
    {!comments.length && <small className="dim">{t('disc.noComments')}</small>}
    <form onSubmit={e => { e.preventDefault(); if (body.trim()) { ws.addComment(id, body.trim()); setBody('') } }}>
      <textarea className="field" maxLength={16384} required placeholder={t('disc.write')} value={body} onChange={e => setBody(e.target.value)} />
      <button className="btn primary" style={{ marginTop: 8 }}>{t('disc.send')}</button>
    </form>
  </>
}

// ---------- quick access cards ----------
export function QuickDialog ({ ws, id, close }) {
  const t = useT()
  useWsEvent(ws, ['tree'])
  const cur = ws.nodeData(id).quick
  const list = ws.allNodes().filter(n => !n.trashed && n.id !== id && ws.isVisible(n.id))
  return <>
    <DlgHead title={t('quick.edit')} close={close} />
    {list.map(n => (
      <label className="check" key={n.id}>
        <input type="checkbox" checked={cur.includes(n.id)} onChange={e => ws.setNode(id, 'quick', e.target.checked ? [...cur, n.id] : cur.filter(x => x !== n.id))} />
        <NodeIcon node={n} /> {n.title || t('common.untitled')}
      </label>
    ))}
  </>
}

export function HelpDialog ({ close }) {
  const t = useT()
  const rows = [['help.search', 'Ctrl K'], ['help.sidebar', 'Ctrl \\'], ['help.blocks', '/'], ['help.mention', '@'], ['help.commands', '>'], ['help.move', 'Alt ↑ / ↓'], ['help.toc', '/toc']]
  return <>
    <DlgHead title={t('help.title')} close={close} />
    <div className="shortcuts">{rows.map(([k, v]) => <div key={k}>{t(k)}<kbd>{v}</kbd></div>)}</div>
  </>
}
