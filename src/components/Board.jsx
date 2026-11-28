// Task manager: kanban board + list. Data: ws.tasks (Y.Map of Y.Map), ws.members.
import React, { useEffect, useState } from 'react'
import { CalendarDays, Columns3, List as ListIcon, Plus, Trash2 } from 'lucide-react'
import { STATUSES, PRIORITIES } from '../lib/workspace'
import { A } from '../lib/appdata'
import { useConfig, useT, useUI, useWsEvent, useYDeep } from '../hooks'
import { Avatar } from './overlays'
import YTextarea from './YTextarea'

const today = () => new Date().toISOString().slice(0, 10)

export default function Board ({ ws, boardId }) {
  const t = useT()
  const ui = useUI()
  const { config } = useConfig()
  useYDeep(ws.tasks)
  useWsEvent(ws, ['members'])
  const [view, setView] = useState(() => localStorage.getItem('bv:' + boardId) || config.defaultBoardView)
  const [filter, setFilter] = useState('all')
  const profile = A.settings.profile
  const members = []; ws.members.forEach((v, k) => members.push({ id: k, ...v }))
  const mem = id => members.find(m => m.id === id)
  const setV = v => { setView(v); localStorage.setItem('bv:' + boardId, v) }

  let tasks = ws.boardTasks(boardId)
  if (filter === 'me') tasks = tasks.filter(t => t.assignee === profile.id)
  else if (filter !== 'all') tasks = tasks.filter(t => t.assignee === filter)
  const open = id => ui.openModal(close => <TaskModal ws={ws} id={id} close={close} />)

  return (
    <div>
      <div className="bar task-toolbar">
        <div className="seg" role="group" aria-label={t('cfg.defaultBoardView')}>
          <button className={view === 'kanban' ? 'on' : ''} aria-pressed={view === 'kanban'} onClick={() => setV('kanban')}><Columns3 size={15} />{t('board.kanban')}</button>
          <button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setV('list')}><ListIcon size={15} />{t('board.list')}</button>
        </div>
        <label className="task-filter"><span className="dim">{t('board.assignee')}</span>
        <select value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">{t('board.all')}</option><option value="me">{t('board.mine')}</option>
          {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>
      </div>
      {view === 'kanban' ? <Kanban ws={ws} boardId={boardId} tasks={tasks} mem={mem} open={open} /> : <List ws={ws} boardId={boardId} tasks={tasks} members={members} open={open} />}
    </div>
  )
}

function DueChip ({ task }) {
  if (!task.due) return null
  const late = task.status !== 'done' && task.due < today()
  return <span className={'chip' + (late ? ' late' : '')}><CalendarDays size={12} /> {task.due.split('-').reverse().slice(0, 2).join('/')}</span>
}
function PrioChip ({ task }) {
  const t = useT()
  return <span className={'chip ' + task.priority}>{t(PRIORITIES.find(p => p.id === task.priority).key)}</span>
}

function Kanban ({ ws, boardId, tasks, mem, open }) {
  const t = useT()
  const [over, setOver] = useState(null)
  const [dragging, setDragging] = useState(null)
  const [adding, setAdding] = useState(null) // status id
  const [title, setTitle] = useState('')
  const commit = st => { const v = title.trim(); if (v) ws.addTask(boardId, st, v); setAdding(null); setTitle('') }

  return (
    <div className="kanban">
      {STATUSES.map(st => {
        const col = tasks.filter(x => x.status === st.id)
        return (
          <div key={st.id} className={'col' + (over === st.id ? ' over' : '')}
            onDragOver={e => { e.preventDefault(); setOver(st.id) }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) }}
            onDrop={e => {
              e.preventDefault(); setOver(null)
              const id = e.dataTransfer.getData('text/plain'); if (!id || !ws.tasks.get(id)) return
              let before = null
              for (const c of e.currentTarget.querySelectorAll('.tcard')) { const r = c.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2 && c.dataset.id !== id) { before = c.dataset.id; break } }
              ws.moveTask(id, st.id, before)
            }}>
            <h4><span className="pill" style={{ background: st.color }} /><span>{t(st.key)}</span><span className="cnt">{col.length}</span></h4>
            <div>
              {col.map(task => {
                const a = mem(task.assignee)
                return (
                  <div key={task.id} className={'tcard' + (dragging === task.id ? ' dragging' : '')} draggable data-id={task.id} role="button" tabIndex={0} onClick={() => open(task.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(task.id) } }}
                    onDragStart={e => { e.dataTransfer.setData('text/plain', task.id); setDragging(task.id) }} onDragEnd={() => setDragging(null)}>
                    <div className="tt">{task.title || t('common.untitled')}</div>
                    <div className="tmeta"><PrioChip task={task} /><DueChip task={task} />{a && <Avatar user={a} size={20} />}</div>
                  </div>
                )
              })}
            </div>
            {adding === st.id
              ? <input className="newt" autoFocus placeholder={t('board.newTaskPh')} value={title} onChange={e => setTitle(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') commit(st.id); else if (e.key === 'Escape') { setAdding(null); setTitle('') } }}
                  onBlur={() => { setAdding(null); setTitle('') }} />
              : <button className="addt" onClick={() => { setAdding(st.id); setTitle('') }}><Plus size={15} />{t('board.newTask')}</button>}
          </div>
        )
      })}
    </div>
  )
}

function List ({ ws, boardId, tasks, members, open }) {
  const t = useT()
  const [title, setTitle] = useState('')
  const sorted = tasks.slice().sort((a, b) => STATUSES.findIndex(s => s.id === a.status) - STATUSES.findIndex(s => s.id === b.status) || a.order - b.order)
  return (
    <div>
      <table className="list">
        <thead><tr>{['board.colTask', 'board.colStatus', 'board.colPriority', 'board.colAssignee', 'board.colDue'].map(h => <th key={h}>{t(h)}</th>)}</tr></thead>
        <tbody>
          {sorted.map(task => (
            <tr key={task.id}>
              <td className="tl"><button onClick={() => open(task.id)}>{task.title || t('common.untitled')}</button></td>
              <td><select value={task.status} onChange={e => ws.moveTask(task.id, e.target.value)}>{STATUSES.map(s => <option key={s.id} value={s.id}>{t(s.key)}</option>)}</select></td>
              <td><select value={task.priority} onChange={e => ws.setTask(task.id, 'priority', e.target.value)}>{PRIORITIES.map(s => <option key={s.id} value={s.id}>{t(s.key)}</option>)}</select></td>
              <td><select value={task.assignee} onChange={e => ws.setTask(task.id, 'assignee', e.target.value)}><option value="">—</option>{members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></td>
              <td><input type="date" value={task.due} onChange={e => ws.setTask(task.id, 'due', e.target.value)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <input className="field" style={{ marginTop: 12, maxWidth: 420 }} placeholder={t('board.newTaskList')} value={title} onChange={e => setTitle(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && title.trim()) { ws.addTask(boardId, 'todo', title.trim()); setTitle('') } }} />
    </div>
  )
}

function TaskModal ({ ws, id, close }) {
  const tr = useT()
  useYDeep(ws.tasks.get(id))
  const m = ws.tasks.get(id)
  const t = m && !m.get('trashed') ? ws.taskData(id) : null
  const [title, setTitle] = useState(t ? t.title : '')
  useEffect(() => { if (!t) close() }, [!t])
  if (!t) return null
  const members = []; ws.members.forEach((v, k) => members.push([k, v.name]))
  return <>
    <input className="tin" maxLength={4096} autoFocus placeholder={tr('task.titlePh')} value={title} onChange={e => { setTitle(e.target.value); ws.setTask(id, 'title', e.target.value) }} />
    <div className="props">
      <label>{tr('board.colStatus')}</label>
      <select value={t.status} onChange={e => ws.setTask(id, 'status', e.target.value)}>{STATUSES.map(s => <option key={s.id} value={s.id}>{tr(s.key)}</option>)}</select>
      <label>{tr('board.colPriority')}</label>
      <select value={t.priority} onChange={e => ws.setTask(id, 'priority', e.target.value)}>{PRIORITIES.map(s => <option key={s.id} value={s.id}>{tr(s.key)}</option>)}</select>
      <label>{tr('board.colAssignee')}</label>
      <select value={t.assignee} onChange={e => ws.setTask(id, 'assignee', e.target.value)}><option value="">{tr('task.nobody')}</option>{members.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      <label>{tr('board.colDue')}</label>
      <input type="date" className="field" value={t.due} onChange={e => ws.setTask(id, 'due', e.target.value)} />
    </div>
    <label className="dim">{tr('task.desc')}</label>
    <YTextarea className="desc" ytext={ws.taskDesc(id)} placeholder={tr('task.descPh')} style={{ minHeight: 120 }} />
    <div className="row" style={{ marginTop: 14, justifyContent: 'space-between' }}>
      <button className="btn danger" onClick={() => { if (confirm(tr('task.confirmDelete'))) { ws.setTask(id, 'trashed', true); close() } }}><Trash2 size={16} />{tr('task.delete')}</button>
      <button className="btn primary" onClick={close}>{tr('common.close')}</button>
    </div>
  </>
}
