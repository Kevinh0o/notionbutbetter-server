import NodeIcon from './NodeIcon'
import React from 'react'
import { useT, useWsEvent } from '../hooks'

export default function ProjectFile ({ ws }) {
  const t = useT()
  useWsEvent(ws, ['status', 'change'])
  const nodes = ws.allNodes().filter(node => node.trashed)
  const tasks = [...ws.tasks].filter(([, task]) => task.get('trashed'))
  return <>
    <div className="card">
      <h3>{ws.name}</h3>
      <p className="dim small">{t('web.projectStored')}</p>
      <p className="dim small">
        {ws.lastSaved ? t('pf.saved', { time: new Date(ws.lastSaved.at).toLocaleTimeString(), size: (ws.lastSaved.size / 1024).toFixed(1) + ' KB' }) : t('pf.notSaved')}
        {ws.saveError && <span role="alert"> · {ws.saveError}</span>}
      </p>
    </div>
    <div className="card">
      <h3>{t('secure.trash')}</h3>
      {!nodes.length && !tasks.length && <span className="dim">{t('secure.trashEmpty')}</span>}
      {nodes.map(node => <div className="srow" key={node.id}>
        <span><NodeIcon node={node} /> {node.title}</span>
        <button className="btn small" onClick={() => ws.setNode(node.id, 'trashed', false)}>{t('secure.restoreItem')}</button>
      </div>)}
      {tasks.map(([id, task]) => <div className="srow" key={id}>
        <span>{task.get('title')}</span>
        <button className="btn small" onClick={() => ws.setTask(id, 'trashed', false)}>{t('secure.restoreItem')}</button>
      </div>)}
    </div>
  </>
}
