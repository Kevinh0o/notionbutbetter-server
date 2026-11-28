import NodeIcon from './NodeIcon'
// Main content of a tree item: cover + icon + title + description, then a body depending on the type.
import React, { useEffect, useRef, useState } from 'react'
import { ImagePlus, LoaderCircle, SlidersHorizontal } from 'lucide-react'
import { useT, useWsEvent, useYDeep } from '../hooks'
import { coverStyle } from '../lib/content'
import PageEditor from './PageEditor'
import Board from './Board'
import Database, { Cell } from './Database'
import { CoverDialog, QuickDialog } from './Dialogs'

export default function NodeView ({ ws, node, select, setExp, createNode, pickIcon, focusId, clearFocus, dlg }) {
  const t = useT()
  useYDeep(ws.nodes)
  if (!node) {
    const loading = !ws.allNodes().length
    return <div className="paper"><div className="empty">{loading ? <><LoaderCircle size={16} /> {t('node.syncing')}</> : t('node.select')}</div></div>
  }
  const cover = coverStyle(ws, node.cover)
  const parent = node.parent ? ws.nodeData(node.parent) : null
  const parentDb = parent && parent.type === 'database' ? parent : null
  const wide = node.wide || node.type === 'board' || node.type === 'database'
  const quick = node.quick.map(id => ws.nodeData(id)).filter(n => n && !n.trashed)
  return (
    <div className={'document' + (wide ? ' wide' : '')}>
      {cover && <div className="hero" style={cover}><button onClick={() => dlg(close => <CoverDialog ws={ws} id={node.id} close={close} />)}><ImagePlus size={14} />{t('menu.cover')}</button></div>}
      <div className={'paper' + (cover ? ' hasCover' : '')}>
        <Head ws={ws} node={node} pickIcon={pickIcon} focus={focusId === node.id} clearFocus={clearFocus} />
        <Description ws={ws} node={node} />
        {quick.length > 0 && (
          <section className="quickLinks">
            <div className="sectionTitle"><h2>{t('quick.title')}</h2>
              <button className="tool" title={t('quick.edit')} onClick={() => dlg(close => <QuickDialog ws={ws} id={node.id} close={close} />)}><SlidersHorizontal size={15} /></button></div>
            <div className="cards">
              {quick.map(q => (
                <button key={q.id} className="qcard" onClick={() => select(q.id)}>
                  <div className="qc" style={coverStyle(ws, q.cover) || undefined} />
                  <div className="cardBody"><strong><NodeIcon node={q} /> {q.title || t('common.untitled')}</strong><span>{q.description || t('quick.open')}</span></div>
                </button>
              ))}
            </div>
          </section>
        )}
        {parentDb && (
          <div className="properties">
            {ws.dbFields(parentDb.id).map(f => <div key={f.id}><small>{f.name}</small><Cell ws={ws} rec={node} f={f} /></div>)}
          </div>
        )}
        {node.type === 'page' && <PageEditor ws={ws} pageId={node.id} select={select} locked={node.locked} />}
        {node.type === 'folder' && <Folder ws={ws} node={node} select={select} setExp={setExp} createNode={createNode} />}
        {node.type === 'board' && <Board ws={ws} boardId={node.id} />}
        {node.type === 'database' && <Database ws={ws} db={node} open={select} />}
      </div>
    </div>
  )
}

// Title is kept in local state so typing never fights with remote updates.
function Head ({ ws, node, pickIcon, focus, clearFocus }) {
  const t = useT()
  const [val, setVal] = useState(node.title)
  const ref = useRef()
  useEffect(() => { if (document.activeElement !== ref.current) setVal(node.title) }, [node.title])
  useEffect(() => { if (focus && ref.current) { ref.current.focus(); ref.current.select(); clearFocus() } }, [focus])
  return (
    <>
      <button className="docIcon" onClick={e => pickIcon(e.clientX, e.clientY, node.id)} title={t('menu.icon')}><NodeIcon node={node} size={34} /></button>
      <h1 className="phead">
        <input ref={ref} id="title-input" maxLength={4096} onBlur={() => setVal(ws.nodeData(node.id)?.title || '')} placeholder={t('node.titlePh')} value={val} readOnly={node.locked} onChange={e => { setVal(e.target.value); ws.setNode(node.id, 'title', e.target.value) }} />
      </h1>
    </>
  )
}

function Description ({ ws, node }) {
  const t = useT()
  const [val, setVal] = useState(node.description)
  const ref = useRef()
  useEffect(() => { if (document.activeElement !== ref.current) setVal(node.description) }, [node.description])
  return <input ref={ref} className="description" maxLength={8192} placeholder={t('node.descPh')} value={val} readOnly={node.locked} onChange={e => { setVal(e.target.value); ws.setNode(node.id, 'description', e.target.value) }} />
}

function Folder ({ ws, node, select, setExp, createNode }) {
  const t = useT()
  useWsEvent(ws, ['tree'])
  const kids = ws.children(node.id)
  return (
    <div>
      <div className="bar">
        <button className="btn" onClick={() => createNode('folder', node.id)}><NodeIcon node={{ type: 'folder' }} />{t('menu.newFolder')}</button>
        <button className="btn" onClick={() => createNode('page', node.id)}><NodeIcon node={{ type: 'page' }} />{t('menu.newPage')}</button>
        <button className="btn" onClick={() => createNode('board', node.id)}><NodeIcon node={{ type: 'board' }} />{t('folder.newBoard')}</button>
        <button className="btn" onClick={() => createNode('database', node.id)}><NodeIcon node={{ type: 'database' }} />{t('folder.newDatabase')}</button>
      </div>
      {!kids.length && <div className="empty">{t('folder.empty')}</div>}
      <div className="grid">
        {kids.map(k => {
          const sub = k.type === 'board' ? t('folder.tasks', { n: ws.boardTasks(k.id).length }) : k.type === 'database' ? t('folder.records', { n: ws.records(k.id).length }) : k.type === 'folder' ? t('folder.items', { n: ws.children(k.id).length }) : t('folder.page')
          return (
            <div key={k.id} className="gcard" onClick={() => { setExp(s => s.add(node.id)); select(k.id) }}>
              <span className="gi"><NodeIcon node={k} size={26} /></span>
              <div><div className="gt">{k.title || t('common.untitled')}</div><div className="gs">{sub}</div></div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
