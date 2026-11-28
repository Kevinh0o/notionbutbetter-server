import NodeIcon from './NodeIcon'
// Database node: records are pages (children of the database); views = table | board | gallery | list | calendar | timeline.
// Data: node Y.Map keys `fields` / `views` (JSON arrays) + per-record `values` Y.Map (fieldId -> string).
import React, { useState } from 'react'
import { ArrowUpDown, ArrowUpRight, CalendarDays, ChartGantt, ChevronLeft, ChevronRight, Columns3, LayoutGrid, List, ListFilter, Plus, SlidersHorizontal, Table2 } from 'lucide-react'
import { uid } from '../lib/workspace'
import { FIELD_TYPES, coverStyle, fieldValue } from '../lib/content'
import { useT, useUI, useWsEvent, useYDeep } from '../hooks'
import { DlgHead } from './Dialogs'

const LAYOUTS = { table: Table2, board: Columns3, gallery: LayoutGrid, list: List, calendar: CalendarDays, timeline: ChartGantt }
const DAY = 86400000
const dayIndex = iso => { const n = Date.parse((iso || '').slice(0, 10) + 'T00:00:00Z') / DAY; return Number.isFinite(n) ? Math.floor(n) : null }

function fmtDate (v) { return v ? new Date(v.slice(0, 10) + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—' }

function TagValue ({ value, field }) {
  const idx = Math.max(0, (field.options || []).indexOf(value))
  return <span className={'tag c' + ((idx + (field.type === 'status' ? 0 : 3)) % 6)}>{field.type === 'status' && <i />}{value || '—'}</span>
}

export function Cell ({ ws, rec, f }) {
  const ui = useUI()
  const t = useT()
  const [editing, setEditing] = useState(false)
  const v = fieldValue(ws, rec, f)
  const save = s => { setEditing(false); if (s !== v) ws.setValue(rec.id, f.id, s) }
  if (['created', 'updated', 'id', 'formula', 'rollup'].includes(f.type)) return <span className="computed">{v}</span>
  if (f.type === 'checkbox') return <input type="checkbox" aria-label={f.name} checked={v === 'true'} onChange={e => save(String(e.target.checked))} />
  if (f.type === 'file') {
    const fid = v.startsWith('file:') ? v.slice(5) : ''
    const fm = fid && ws.fileInfo(fid)
    return (
      <div className="fileCell">
        {fm && <button className="btn small" onClick={() => ws.saveFile(fid).catch(e => ui.toast(e.message))}>{fm.name}</button>}
        <label className="fileBtn small">{t('db.attach')}
          <input type="file" onChange={async e => { const x = e.target.files[0]; if (x && x.size < 8 * 1024 * 1024) { try { save('file:' + await ws.addFile(x.name, x.type, new Uint8Array(await x.arrayBuffer()))) } catch (error) { ui.toast(error.message) } } }} />
        </label>
      </div>
    )
  }
  if (editing) {
    if (['select', 'status', 'relation', 'multi'].includes(f.type)) {
      const opts = f.type === 'relation'
        ? ws.allNodes().filter(n => !n.trashed && n.type === 'page' && ws.isVisible(n.id)).map(n => [n.id, n.title || t('common.untitled')])
        : (f.options || []).map(s => [s, s])
      return (
        <select autoFocus multiple={f.type === 'multi'} defaultValue={f.type === 'multi' ? v.split(', ') : v}
          onChange={e => { if (f.type !== 'multi') save(e.target.value) }}
          onBlur={e => f.type === 'multi' ? save(Array.from(e.target.selectedOptions, x => x.value).join(', ')) : setEditing(false)}>
          <option value="">{t('db.empty')}</option>
          {opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      )
    }
    return <input autoFocus className="cellInput" type={['date', 'email', 'url', 'number'].includes(f.type) ? f.type : 'text'} defaultValue={v}
      onBlur={e => save(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false) }} />
  }
  const shown = v && ['select', 'status'].includes(f.type) ? <TagValue field={f} value={v} />
    : f.type === 'date' ? fmtDate(v)
      : f.type === 'relation' ? (ws.nodeData(v) ? ws.nodeData(v).title : '—')
        : f.type === 'multi' && v ? v.split(', ').map(x => <TagValue key={x} field={f} value={x} />)
          : (v || '—')
  return <button className="cellButton" title={f.name} onClick={() => setEditing(true)}>{shown}</button>
}

export default function Database ({ ws, db, open, embedded }) {
  const t = useT()
  const ui = useUI()
  useYDeep(ws.nodes)
  useWsEvent(ws, ['status', 'change'])
  const fields = ws.dbFields(db.id); const views = ws.dbViews(db.id)
  const [vid, setVid] = useState(null)
  const [cursor, setCursor] = useState(() => new Date())
  const [manual, setManual] = useState(null)
  const view = views.find(x => x.id === vid) || views[0]
  if (!view) return null
  const setFields = list => ws.setNode(db.id, 'fields', list)
  const setViews = list => ws.setNode(db.id, 'views', list)
  const change = patch => setViews(views.map(x => (x.id === view.id ? { ...x, ...patch } : x)))
  const get = (rec, f) => fieldValue(ws, rec, f)
  const visible = fields.filter(f => !(view.hidden || []).includes(f.id))
  const group = fields.find(f => f.id === view.group) || fields.find(f => f.type === 'status') || fields[0]
  const dates = fields.filter(f => f.type === 'date'); const dateField = dates[0]
  const q = (view.filter || '').toLowerCase()
  const rows = ws.records(db.id).filter(r => !q || [r.title, ...fields.map(f => get(r, f))].join(' ').toLowerCase().includes(q))
  if (view.sort) {
    const f = fields.find(x => x.id === view.sort)
    rows.sort((a, b) => (f ? get(a, f) : a.title).localeCompare(f ? get(b, f) : b.title, undefined, { numeric: true }))
  }
  const title = r => <button className="recordTitle" onClick={() => open(r.id)}><span><NodeIcon node={r} /></span>{r.title || t('common.untitled')}</button>
  const addRecord = () => ui.openModal(close => <FormDialog title={t('db.newRecord')} close={close} onSubmit={d => { const id = ws.addRecord(db.id, d.name); const sf = fields.find(f => f.type === 'status' && f.options && f.options[0]); if (sf) ws.setValue(id, sf.id, sf.options[0]); close() }}><label>{t('db.name')}<input name="name" autoFocus /></label></FormDialog>)
  const groups = group ? [...new Set([...(group.options || []), ...rows.map(r => get(r, group))])] : ['']
  const viewDate = r => (dateField ? get(r, dateField) : '')

  const addView = () => ui.openModal(close => (
    <FormDialog title={t('db.newView')} close={close} onSubmit={d => { const id = uid(); setViews([...views, { id, name: d.name || t('db.layout.' + d.kind), type: d.kind }]); setVid(id); close() }}>
      <label>{t('db.name')}<input name="name" autoFocus /></label>
      <label>{t('db.layout')}<select name="kind">{Object.keys(LAYOUTS).map(k => <option key={k} value={k}>{t('db.layout.' + k)}</option>)}</select></label>
    </FormDialog>))
  const filterDlg = () => ui.openModal(close => <FormDialog title={t('db.filter')} close={close} onSubmit={d => { change({ filter: d.name }); close() }}><label>{t('db.filterText')}<input name="name" autoFocus defaultValue={view.filter || ''} /></label></FormDialog>)
  const sortDlg = () => ui.openModal(close => (
    <FormDialog title={t('db.sort')} close={close} onSubmit={d => { change({ sort: d.kind }); close() }}>
      <select name="kind" defaultValue={view.sort || ''}><option value="">{t('db.manual')}</option><option value="title">{t('db.name')}</option>{fields.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
    </FormDialog>))
  const fieldDlg = () => ui.openModal(close => <FieldDialog ws={ws} db={db} fields={fields} close={close} onSave={f => { setFields([...fields, f]); close() }} />)
  const propsDlg = () => ui.openModal(close => (
    <PropsDialog ws={ws} db={db} view={view} fields={fields} change={change} addField={() => { close(); fieldDlg() }} close={close}
      delField={id => { setFields(fields.filter(f => f.id !== id)) }} />))
  const delView = () => { if (views.length > 1 && confirm(t('db.deleteView'))) { setViews(views.filter(v => v.id !== view.id)); setVid(null) } }

  const first = manual ?? rows.reduce((min, r) => { const d = dayIndex(get(r, dates[0] || {})); return d === null ? min : min === null ? d : Math.min(min, d) }, null) ?? Math.floor(Date.now() / DAY)
  const dlabel = n => new Date(n * DAY).toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short' })

  return (
    <section className="database">
      {embedded && <div className="sectionTitle"><h2><NodeIcon node={db} /> {db.title}</h2><button className="quiet" onClick={() => open(db.id)}>{t('db.openBase')} <ArrowUpRight size={14} /></button></div>}
      <div className="dbToolbar">
        <div className="tabs">
          {views.map(v => { const Icon = LAYOUTS[v.type] || Table2; return <button key={v.id} className={view.id === v.id ? 'active' : ''} onClick={() => setVid(v.id)} onDoubleClick={delView}><Icon size={15} />{v.name}</button> })}
          <button className="tool" title={t('db.newView')} onClick={addView}><Plus size={15} /></button>
        </div>
        <div className="dbTools">
          <button className={'tool' + (view.filter ? ' selected' : '')} title={t('db.filter')} onClick={filterDlg}><ListFilter size={17} /></button>
          <button className={'tool' + (view.sort ? ' selected' : '')} title={t('db.sort')} onClick={sortDlg}><ArrowUpDown size={15} /></button>
          <button className="tool" title={t('db.properties')} onClick={propsDlg}><SlidersHorizontal size={15} /></button>
          <button className="newBtn" onClick={addRecord}><Plus size={14} />{t('db.new')}</button>
        </div>
      </div>

      {view.type === 'table' && (
        <div className="tableScroll">
          <table>
            <thead><tr><th>{t('db.name')}</th>{visible.map(f => <th key={f.id}>{f.name}</th>)}<th className="plusCol"><button className="tool" title={t('db.newProp')} onClick={fieldDlg}><Plus size={14} /></button></th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.id}><td>{title(r)}</td>{visible.map(f => <td key={f.id}><Cell ws={ws} rec={r} f={f} /></td>)}<td /></tr>)}</tbody>
          </table>
        </div>
      )}

      {view.type === 'board' && (
        <div className="dboard">
          {groups.map(key => (
            <div key={key} onDragOver={e => e.preventDefault()} onDrop={e => { const id = e.dataTransfer.getData('nbb/record'); if (group && rows.some(r => r.id === id)) ws.setValue(id, group.id, key) }}>
              <h4>{key || t('db.noGroup')}</h4>
              {rows.filter(r => !group || get(r, group) === key).map(r => <div key={r.id} className="dcard" draggable onDragStart={e => e.dataTransfer.setData('nbb/record', r.id)}>{title(r)}</div>)}
            </div>
          ))}
        </div>
      )}

      {view.type === 'timeline' && (
        <section className="timelineView">
          <div className="monthNav">
            <button className="tool" onClick={() => setManual(first - 14)}><ChevronLeft size={16} /></button>
            {dlabel(first)} – {dlabel(first + 13)}
            <button className="tool" onClick={() => setManual(first + 14)}><ChevronRight size={16} /></button>
            <button className="btn small" onClick={() => setManual(Math.floor(Date.now() / DAY))}>{t('db.today')}</button>
          </div>
          <div className="timelineScroll"><div className="timeGrid">
            <b>{t('db.name')}</b>
            <div className="timeAxis">{Array.from({ length: 14 }, (_, i) => <small key={i}>{new Date((first + i) * DAY).getUTCDate()}</small>)}</div>
            {rows.map(r => {
              const s = dayIndex(dates[0] ? get(r, dates[0]) : ''); const e = Math.max(s ?? 0, (dates[1] ? dayIndex(get(r, dates[1])) : null) ?? s ?? 0)
              return (
                <div className="timeRow" key={r.id}>
                  <button onClick={() => open(r.id)}>{r.title}</button>
                  <div className="timeAxis">
                    {s === null ? <small className="noDate">{t('db.noDate')}</small>
                      : s <= first + 13 && e >= first
                        ? <button className="duration" title={dlabel(s) + ' – ' + dlabel(e)} style={{ gridColumn: Math.max(s - first, 0) + 1 + ' / ' + (Math.min(e - first, 13) + 2) }} onClick={() => open(r.id)}>{r.title}</button> : null}
                  </div>
                </div>
              )
            })}
          </div></div>
        </section>
      )}

      {view.type === 'calendar' && <>
        <div className="monthNav">
          <button className="tool" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><ChevronLeft /></button>
          {cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          <button className="tool" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><ChevronRight /></button>
        </div>
        <div className="cal">
          {Array.from({ length: 7 }, (_, i) => <b key={i}>{new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' })}</b>)}
          {Array.from({ length: new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay() }, (_, i) => <div key={'b' + i} className="blank" />)}
          {Array.from({ length: new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate() }, (_, i) => {
            const key = [cursor.getFullYear(), String(cursor.getMonth() + 1).padStart(2, '0'), String(i + 1).padStart(2, '0')].join('-')
            return <div key={i}>{i + 1}{rows.filter(r => viewDate(r) === key).map(r => <div key={r.id}>{title(r)}</div>)}</div>
          })}
        </div>
      </>}

      {(view.type === 'gallery' || view.type === 'list') && (
        <div className={'recordLayout ' + view.type}>
          {rows.map(r => {
            const cs = coverStyle(ws, ws.nodeData(r.id).cover)
            return (
              <article key={r.id}>
                {view.type === 'gallery' && cs && <div className="gcover" style={cs} />}
                {title(r)}
                {visible.slice(0, view.type === 'gallery' ? 3 : 1).map(f => <Cell key={f.id} ws={ws} rec={r} f={f} />)}
              </article>
            )
          })}
        </div>
      )}
      <button className="addRow" onClick={addRecord}><Plus size={15} /> {t('db.newRecord')}</button>
    </section>
  )
}

// small generic form dialog (uncontrolled inputs -> plain object)
function FormDialog ({ title, close, onSubmit, children }) {
  const t = useT()
  return <>
    <DlgHead title={title} close={close} />
    <form className="dform" onSubmit={e => { e.preventDefault(); onSubmit(Object.fromEntries(new FormData(e.currentTarget))) }}>
      {children}
      <button className="newBtn">{t('db.save')}</button>
    </form>
  </>
}

function PropsDialog ({ ws, db, view, fields, change, addField, delField, close }) {
  const t = useT()
  const [, force] = useState(0)
  const hidden = view.hidden || []
  return <>
    <DlgHead title={t('db.properties')} close={close} />
    <h4>{t('db.visibleProps')}</h4>
    {fields.map(f => (
      <label className="check" key={f.id}>
        <input type="checkbox" checked={!hidden.includes(f.id)} onChange={e => { change({ hidden: e.target.checked ? hidden.filter(k => k !== f.id) : [...hidden, f.id] }); force(x => x + 1) }} />
        {f.name} <small className="dim">{t('ft.' + f.type)}</small>
        <button type="button" className="tool delf" title={t('task.delete')} onClick={() => { if (confirm(t('db.deleteProp', { name: f.name }))) { delField(f.id); close() } }}>×</button>
      </label>
    ))}
    <label>{t('db.groupBy')}
      <select value={view.group || ''} onChange={e => change({ group: e.target.value })}>
        <option value="">{t('db.auto')}</option>{fields.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>
    <button className="newBtn" onClick={addField}>{t('db.newProp')}</button>
  </>
}

function FieldDialog ({ ws, db, fields, close, onSave }) {
  const t = useT()
  const [type, setType] = useState('text'); const [source, setSource] = useState(''); const [op, setOp] = useState('count')
  const dbs = ws.allNodes().filter(n => n.type === 'database' && !n.trashed && ws.isVisible(n.id))
  const srcFields = source ? ws.dbFields(source) : []
  const numbers = fields.filter(f => f.type === 'number')
  return <FormDialog title={t('db.newProp')} close={close} onSubmit={d => {
    const f = { id: uid(), name: (d.name || '').trim() || t('ft.' + type), type }
    for (const k of ['left', 'right', 'operator', 'source', 'relation', 'amount']) if (d[k]) f[k] = d[k]
    if (['select', 'multi', 'status'].includes(type)) f.options = String(d.options || '').split(',').map(x => x.trim()).filter(Boolean)
    onSave(f)
  }}>
    <label>{t('db.name')}<input name="name" autoFocus /></label>
    <label>{t('db.type')}<select value={type} onChange={e => setType(e.target.value)}>{FIELD_TYPES.map(k => <option key={k} value={k}>{t('ft.' + k)}</option>)}</select></label>
    {type === 'formula' && <>
      <label>{t('db.first')}<select required name="left">{numbers.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
      <label>{t('db.operation')}<select name="operator">{['+', '-', '*', '/'].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>{t('db.second')}<select required name="right">{numbers.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
      {!numbers.length && <small className="dim">{t('db.needNumbers')}</small>}
    </>}
    {type === 'rollup' && <>
      <label>{t('db.sourceDb')}<select required name="source" value={source} onChange={e => setSource(e.target.value)}><option value="">{t('db.pickDb')}</option>{dbs.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      <label>{t('db.relation')}<select required name="relation">{srcFields.filter(f => f.type === 'relation').map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
      <label>{t('db.aggregate')}<select name="operator" value={op} onChange={e => setOp(e.target.value)}><option value="count">{t('db.count')}</option><option value="sum">{t('db.sum')}</option></select></label>
      {op === 'sum' && <label>{t('db.sumField')}<select required name="amount">{srcFields.filter(f => f.type === 'number').map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
    </>}
    {['select', 'multi', 'status'].includes(type) && <label>{t('db.options')}<input required name="options" /></label>}
  </FormDialog>
}
