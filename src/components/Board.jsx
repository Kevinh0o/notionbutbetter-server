import React, { useEffect, useId, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, CircleUserRound, Columns3, FileText, Flag, List as ListIcon, ListFilter, Plus, Search, Trash2, X } from 'lucide-react'
import { STATUSES, PRIORITIES } from '../lib/workspace'
import { A } from '../lib/appdata'
import { useConfig, useT, useWsEvent, useYDeep } from '../hooks'
import { getLanguage } from '../lib/i18n'
import { Avatar } from './overlays'
import YTextarea from './YTextarea'

const PROPERTIES = [
  ['status', 'board.colStatus', ListFilter],
  ['priority', 'board.colPriority', Flag],
  ['assignee', 'board.colAssignee', CircleUserRound],
  ['due', 'board.colDue', CalendarDays]
]

export default function Board ({ ws, boardId }) {
  const t = useT()
  const { config } = useConfig()
  useYDeep(ws.tasks)
  useWsEvent(ws, ['members'])
  const [savedView, setSavedView] = useState(() => localStorage.getItem('bv:' + boardId))
  const view = savedView || config.defaultBoardView
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(null)
  const [taskId, setTaskId] = useState(null)
  const taskTrigger = useRef(null)
  const addTrigger = useRef(null)
  const newButton = useRef(null)
  const members = Array.from(ws.members, ([id, member]) => ({ ...member, id }))
  const assignee = filter === 'me' ? A.settings.profile.id : filter
  const search = query.trim().toLocaleLowerCase()
  const matches = title => title.toLocaleLowerCase().includes(search)
  const tasks = ws.boardTasks(boardId).filter(task =>
    (filter === 'all' || task.assignee === assignee) && matches(task.title || t('common.untitled')))
  const taskMap = taskId && ws.tasks.get(taskId)
  const selected = taskMap && !taskMap.get('trashed') ? ws.taskData(taskId) : null

  const setView = next => {
    if (next === view) return
    setSavedView(next)
    setAdding(null)
    localStorage.setItem('bv:' + boardId, next)
  }
  const startAdding = (location, button) => {
    addTrigger.current = button
    setAdding(location)
  }
  const cancel = () => {
    setAdding(null)
    const button = addTrigger.current
    requestAnimationFrame(() => { if (newButton.current) (button?.isConnected ? button : newButton.current).focus() })
  }
  const create = (title, status = 'todo') => {
    ws.addTask(boardId, status, title, filter === 'all' ? '' : assignee)
    if (!matches(title)) setQuery('')
    cancel()
  }
  const open = (id, button) => {
    taskTrigger.current = button
    setTaskId(id)
  }
  const close = () => {
    setTaskId(null)
    const button = taskTrigger.current
    if (button?.isConnected && taskMap && !taskMap.get('trashed')) button.focus()
    else newButton.current?.focus()
  }
  useEffect(() => {
    if (taskId && !selected) close()
  }, [taskId, selected === null])

  return (
    <div className="task-board">
      <div className="task-toolbar">
        <div className="task-views" role="group" aria-label={t('cfg.defaultBoardView')}>
          <button aria-pressed={view === 'list'} onClick={() => setView('list')}><ListIcon size={16} />{t('board.list')}</button>
          <button aria-pressed={view === 'kanban'} onClick={() => setView('kanban')}><Columns3 size={16} />{t('board.kanban')}</button>
        </div>
        <div className="task-actions">
          <label className="task-search">
            <Search size={15} aria-hidden="true" />
            <input type="search" aria-label={t('board.search')} placeholder={t('board.search')} value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <SelectControl className={'task-filter' + (filter === 'all' ? '' : ' is-filtered')} label={t('board.colAssignee')} value={filter} change={setFilter}
            options={[['all', t('board.all')], ['me', t('board.mine')], ...members.map(m => [m.id, m.name])]}>
            <ListFilter size={16} />
            <span>{filter === 'all' ? t('board.colAssignee') : filter === 'me' ? t('board.mine') : members.find(m => m.id === filter)?.name || t('board.unknownAssignee')}</span>
            <ChevronDown size={12} />
          </SelectControl>
          <button ref={newButton} className="btn primary task-new" onClick={e => startAdding('toolbar', e.currentTarget)}><Plus size={15} />{t('board.newTask')}</button>
        </div>
      </div>
      {adding === 'toolbar' && <TaskComposer create={create} cancel={cancel} />}
      {view === 'kanban'
        ? <Kanban ws={ws} boardId={boardId} tasks={tasks} members={members} open={open} adding={adding} startAdding={startAdding} cancel={cancel} create={create} />
        : <>
          <TaskList ws={ws} tasks={tasks} members={members} open={open} filtered={filter !== 'all' || !!search} />
          <button hidden={adding === 'list'} className="addt task-list-add" onClick={e => startAdding('list', e.currentTarget)}><Plus size={16} />{t('board.newTask')}</button>
          {adding === 'list' && <TaskComposer create={create} cancel={cancel} />}
        </>}
      {selected && <TaskPeek key={selected.id} ws={ws} task={selected} members={members} close={close} />}
    </div>
  )
}

function TaskComposer ({ create, cancel }) {
  const t = useT()
  const [title, setTitle] = useState('')
  return <form className="task-composer" onSubmit={e => { e.preventDefault(); if (title.trim()) create(title.trim()) }}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); cancel() } }}>
    <FileText size={16} aria-hidden="true" />
    <input autoFocus maxLength={4096} aria-label={t('task.titlePh')} placeholder={t('task.titlePh')} value={title} onChange={e => setTitle(e.target.value)} />
    <button className="tool" disabled={!title.trim()} type="submit" aria-label={t('board.newTask')} title={t('board.newTask')}><Plus size={17} /></button>
    <button className="tool" type="button" onClick={cancel} aria-label={t('common.close')} title={t('common.close')}><X size={16} /></button>
  </form>
}

function SelectControl ({ label, value, change, options, className = '', children }) {
  return <span className={'task-control ' + className}>
    <span className="task-control-face" aria-hidden="true">{children}</span>
    <select aria-label={label} title={label} value={value} onChange={e => change(e.target.value)}>
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </span>
}

function StatusBadge ({ status }) {
  const t = useT()
  return <span className={'task-status task-status-' + status.id}>{t(status.key)}</span>
}

function PriorityBadge ({ priority }) {
  const t = useT()
  return <span className={'chip ' + priority.id}>{t(priority.key)}</span>
}

function isOverdue (task, due = new Date(task.due + 'T00:00:00')) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return task.status !== 'done' && due < today
}

function DueLabel ({ task }) {
  const t = useT()
  const date = new Date(task.due + 'T00:00:00')
  const valid = task.due && !Number.isNaN(date.getTime())
  const format = { day: 'numeric', month: 'short' }
  if (date.getFullYear() !== new Date().getFullYear()) format.year = 'numeric'
  return <span className={'task-date' + (isOverdue(task, date) ? ' late' : '')}>
    <CalendarDays size={14} />{valid ? date.toLocaleDateString(getLanguage(), format) : (task.due || t('board.colDue'))}
  </span>
}

function TaskProperty ({ field, label, ws, task, members }) {
  const t = useT()
  const change = value => ws.setTask(task.id, field, value)
  if (field === 'due') {
    return <span className={'task-control task-due' + (task.due ? '' : ' is-empty')}>
      <span className="task-control-face" aria-hidden="true"><DueLabel task={task} /></span>
      <input className={isOverdue(task) ? 'late' : undefined} type="date" aria-label={label} title={label} value={task.due} onChange={e => change(e.target.value)} />
    </span>
  }
  if (field === 'assignee') {
    const member = members.find(m => m.id === task.assignee)
    const options = [['', t('task.nobody')], ...members.map(m => [m.id, m.name])]
    if (task.assignee && !member) options.push([task.assignee, t('board.unknownAssignee')])
    return <SelectControl label={label} value={task.assignee} change={change} options={options} className={'task-assignee' + (task.assignee ? '' : ' is-empty')}>
      {member ? <Avatar user={member} size={18} /> : <CircleUserRound size={16} />}
      <span>{member?.name || t(task.assignee ? 'board.unknownAssignee' : 'task.nobody')}</span>
    </SelectControl>
  }
  const isStatus = field === 'status'
  const choices = isStatus ? STATUSES : PRIORITIES
  const option = choices.find(choice => choice.id === task[field]) || (isStatus ? STATUSES[0] : PRIORITIES[1])
  return <SelectControl label={label} value={option.id} change={isStatus ? value => ws.moveTask(task.id, value) : change}
    options={choices.map(choice => [choice.id, t(choice.key)])}>
    {isStatus ? <StatusBadge status={option} /> : <PriorityBadge priority={option} />}
  </SelectControl>
}

function TaskList ({ ws, tasks, members, open, filtered }) {
  const t = useT()
  const sorted = tasks.slice().sort((a, b) => STATUSES.findIndex(s => s.id === a.status) - STATUSES.findIndex(s => s.id === b.status) || a.order - b.order)
  if (!sorted.length) return <p className="task-empty" role="status">{t(filtered ? 'board.noMatches' : 'board.empty')}</p>
  return <ul className="task-list" aria-label={t('board.list')}>
    {sorted.map(task => (
      <li className="task-row" key={task.id}>
        <button className="task-row-title" title={task.title || t('common.untitled')} onClick={e => open(task.id, e.currentTarget)}>
          <FileText size={17} aria-hidden="true" /><span>{task.title || t('common.untitled')}</span>
        </button>
        <div className="task-row-properties">
          {PROPERTIES.map(([field, key]) => <TaskProperty key={field} field={field} label={t(key)} ws={ws} task={task} members={members} />)}
        </div>
      </li>
    ))}
  </ul>
}

function Kanban ({ ws, boardId, tasks, members, open, adding, startAdding, cancel, create }) {
  const t = useT()
  const [over, setOver] = useState(null)
  const [dragging, setDragging] = useState(null)
  return (
    <div className="kanban">
      {STATUSES.map(status => {
        const column = tasks.filter(task => task.status === status.id)
        return (
          <div key={status.id} className={'col' + (over === status.id ? ' over' : '')}
            onDragOver={e => { if (dragging) { e.preventDefault(); setOver(status.id) } }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) }}
            onDrop={e => {
              e.preventDefault(); setOver(null)
              const id = e.dataTransfer.getData('text/plain')
              const task = ws.tasks.get(id)
              if (!dragging || id !== dragging || task?.get('board') !== boardId || task.get('trashed')) return
              const before = Array.from(e.currentTarget.querySelectorAll('.tcard')).find(card => {
                const bounds = card.getBoundingClientRect()
                return card.dataset.id !== id && e.clientY < bounds.top + bounds.height / 2
              })
              ws.moveTask(id, status.id, before?.dataset.id)
            }}>
            <h4><StatusBadge status={status} /><span className="cnt">{column.length}</span></h4>
            {column.map(task => {
              const member = members.find(m => m.id === task.assignee)
              const priority = PRIORITIES.find(p => p.id === task.priority) || PRIORITIES[1]
              return (
                <button key={task.id} className={'tcard' + (dragging === task.id ? ' dragging' : '')} draggable data-id={task.id} onClick={e => open(task.id, e.currentTarget)}
                  onDragStart={e => { e.dataTransfer.setData('text/plain', task.id); setDragging(task.id) }} onDragEnd={() => { setDragging(null); setOver(null) }}>
                  <span className="tt">{task.title || t('common.untitled')}</span>
                  <span className="tmeta"><PriorityBadge priority={priority} />{task.due && <DueLabel task={task} />}{member && <Avatar user={member} size={20} />}</span>
                </button>
              )
            })}
            <button hidden={adding === status.id} className="addt" onClick={e => startAdding(status.id, e.currentTarget)}><Plus size={15} />{t('board.newTask')}</button>
            {adding === status.id && <TaskComposer create={title => create(title, status.id)} cancel={cancel} />}
          </div>
        )
      })}
    </div>
  )
}

function TaskPeek ({ ws, task, members, close }) {
  const t = useT()
  const descriptionId = useId()
  const titleRef = useRef(null)
  const [draft, setDraft] = useState(null)
  useEffect(() => { titleRef.current.focus({ preventScroll: true }) }, [])
  return <aside className="task-peek" aria-label={t('board.details')}
    onKeyDown={e => { if (e.key === 'Escape' && e.target.tagName !== 'SELECT' && e.target.type !== 'date') { e.stopPropagation(); close() } }}>
    <header className="task-peek-top">
      <span><FileText size={16} />{t('board.colTask')}</span>
      <button className="tool" onClick={close} aria-label={t('common.close')} title={t('common.close')}><X size={19} /></button>
    </header>
    <div className="task-peek-body">
      <input ref={titleRef} className="task-peek-title" maxLength={4096} aria-label={t('task.titlePh')} placeholder={t('common.untitled')}
        value={draft ?? task.title} onBlur={() => setDraft(null)} onChange={e => { setDraft(e.target.value); ws.setTask(task.id, 'title', e.target.value) }} />
      <dl className="task-peek-properties">
        {PROPERTIES.map(([field, key, Icon]) => <div key={field}>
          <dt><Icon size={16} aria-hidden="true" />{t(key)}</dt>
          <dd><TaskProperty field={field} label={t(key)} ws={ws} task={task} members={members} /></dd>
        </div>)}
      </dl>
      <label className="task-description-label" htmlFor={descriptionId}>{t('task.desc')}</label>
      <YTextarea id={descriptionId} className="task-description" ytext={ws.taskDesc(task.id)} placeholder={t('task.descPh')} />
      <button className="tool task-delete" onClick={() => { if (confirm(t('task.confirmDelete'))) { ws.setTask(task.id, 'trashed', true); close() } }}>
        <Trash2 size={15} />{t('task.delete')}
      </button>
    </div>
  </aside>
}
