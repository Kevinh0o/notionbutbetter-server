import NodeIcon from './NodeIcon'
// Block page editor (text, headings, list, to-do, quote, code, callout, divider, TOC, equation, columns, page link, file) with collaborative editing.
// Data: ws.blocks(pageId) = Y.Array of Y.Map { id, type, checked, text: Y.Text, [text2: Y.Text (columns)], [ref: page/file id] }
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { AlignLeft, CheckSquare, Code, Columns2, FileUp, GripVertical, Heading1, Heading2, Heading3, Lightbulb, Link2, List, ListTree, Minus, Plus, Quote, Sigma, Trash2 } from 'lucide-react'
import { LOCAL } from '../lib/workspace'
import { useForce, useT, useUI } from '../hooks'
import YTextarea from './YTextarea'
import Attachments from './Attachments'
import { PagePicker } from './Dialogs'
import * as Y from 'yjs'

// [type, i18n label key]
export const BLOCK_TYPES = [
  ['text', 'block.text'], ['h1', 'block.h1'], ['h2', 'block.h2'], ['h3', 'block.h3'],
  ['bullet', 'block.bullet'], ['todo', 'block.todo'], ['quote', 'block.quote'], ['code', 'block.code'],
  ['callout', 'block.callout'], ['divider', 'block.divider'], ['toc', 'block.toc'], ['equation', 'block.equation'],
  ['columns', 'block.columns'], ['pagelink', 'block.pagelink'], ['file', 'block.file']
]
// blocks without a plain text area
const BLOCK_ICONS = { text: AlignLeft, h1: Heading1, h2: Heading2, h3: Heading3, bullet: List, todo: CheckSquare,
  quote: Quote, code: Code, callout: Lightbulb, divider: Minus, toc: ListTree, equation: Sigma, columns: Columns2, pagelink: Link2, file: FileUp }

const NO_TEXT = ['divider', 'toc', 'pagelink', 'file']
// markdown shortcuts: a prefix typed at the start of a "text" block turns it into that type
const MD = [['### ', 'h3'], ['## ', 'h2'], ['# ', 'h1'], ['- ', 'bullet'], ['* ', 'bullet'], ['[] ', 'todo'], ['> ', 'quote'], ['```', 'code'], ['---', 'divider'], ['$$', 'equation']]

export default function PageEditor ({ ws, pageId, select, locked }) {
  const force = useForce()
  const refs = useRef(new Map()) // blockId -> textarea
  const drag = useRef(null)
  const [drop, setDrop] = useState(null)
  const pending = useRef(null) // focus to apply after the next render
  useEffect(() => { ws.on('change', force); ws.on('status', force); return () => { ws.off('change', force); ws.off('status', force) } }, [ws])
  const items = ws.blockItems(pageId).map(({ block }) => block)
  const arr = { length: items.length, get: i => items[i], toArray: () => items }
  useEffect(() => { if (!ws.blockItems(pageId).length && !locked) ws.addBlock(pageId, 0) }, [ws, pageId, items.length, locked])
  useLayoutEffect(() => {
    const p = pending.current; if (!p) return
    const ta = refs.current.get(p.id); if (!ta) return
    pending.current = null; placeCaret(ta, p.where)
  })

  const api = {
    ws, arr, pageId, refs, select, locked, drop,
    startDrag (event, block) {
      drag.current = block
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('application/x-nbb-block', block.get('id'))
    },
    endDrag () { drag.current = null; setDrop(null) },
    dragOver (event, block) {
      if (!drag.current || drag.current === block || locked) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      const { top, height } = event.currentTarget.getBoundingClientRect()
      const side = event.clientY < top + height / 2 ? 'before' : 'after'
      setDrop(previous => previous?.block === block && previous.side === side ? previous : { block, side })
    },
    dropOn (event, block) {
      const moving = drag.current
      if (!moving || moving === block || locked) return
      event.preventDefault()
      api.endDrag()
      const blocks = ws.blockItems(pageId).map(item => item.block)
      const from = blocks.indexOf(moving); const target = blocks.indexOf(block)
      if (from < 0 || target < 0) return
      const { top, height } = event.currentTarget.getBoundingClientRect()
      const after = event.clientY >= top + height / 2
      ws.moveBlock(pageId, moving, target + Number(after) - Number(from < target))
    },
    idx: m => arr.toArray().indexOf(m),
    focusBlock (i, where, dir = 0) {
      const m = ws.blockItems(pageId)[i]?.block; if (!m) return
      if (dir && NO_TEXT.includes(m.get('type'))) return api.focusBlock(i + dir, where, dir)
      const id = m.get('id'); const ta = refs.current.get(id)
      if (ta) { const t = m.get('text').toString(); if (ta.value !== t) { ta.value = t; ta.dispatchEvent(new Event('autosize')) } placeCaret(ta, where) } else pending.current = { id, where }
    },
    move (m, d) {
      const i = api.idx(m); const j = i + d
      if (j < 0 || j >= arr.length) return
      ws.moveBlock(pageId, m, j)
      pending.current = { id: m.get('id'), where: 'end' }
    }
  }
  return (
    <div className={locked ? 'locked' : ''}>
      <div className="blocks">{items.map(m => <Block key={m.get('id')} m={m} api={api} />)}</div>
      {!locked && <div className="pad" onClick={() => {
        const its = arr.toArray(); const last = its[its.length - 1]
        if (last && last.get('type') === 'text' && !last.get('text').length) api.focusBlock(its.length - 1, 'end')
        else { ws.addBlock(pageId, its.length, 'text', ''); api.focusBlock(its.length, 'end') }
      }} />}
      {!locked && <Attachments ws={ws} pageId={pageId} />}
    </div>
  )
}

function placeCaret (ta, where) {
  ta.focus()
  const p = where === 'end' ? ta.value.length : where === 'start' ? 0 : where
  ta.setSelectionRange(p, p)
}

function Equation ({ ytext }) {
  const el = useRef(); const force = useForce()
  useEffect(() => { ytext.observe(force); return () => ytext.unobserve(force) }, [ytext])
  const src = ytext.toString()
  useLayoutEffect(() => { if (el.current) katex.render(src || '\\,', el.current, { throwOnError: false, displayMode: true, trust: false }) }, [src])
  return <div className="eqOut" ref={el} />
}

function Toc ({ api }) {
  const t = useT()
  const heads = api.arr.toArray().filter(m => ['h1', 'h2', 'h3'].includes(m.get('type')))
  return (
    <div className="outline">
      {heads.map(m => (
        <button key={m.get('id')} style={{ paddingLeft: (Number(m.get('type')[1]) - 1) * 14 }}
          onClick={() => { const e = document.querySelector(`[data-bid="${m.get('id')}"]`); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>{m.get('text').toString() || t('common.untitled')}</button>
      ))}
      {!heads.length && <span className="dim">{t('block.tocEmpty')}</span>}
    </div>
  )
}

function Block ({ m, api }) {
  const { ws, arr, pageId, locked } = api
  const t = useT()
  const ui = useUI()
  const force = useForce()
  useEffect(() => { m.observe(force); return () => m.unobserve(force) }, [m])
  const id = m.get('id'); const type = m.get('type'); const checked = !!m.get('checked'); const ytext = m.get('text')
  const pickPage = (targetBlock = m) => ui.openModal(close => <PagePicker ws={ws} title={t('block.pickPage')} close={close} exclude={pageId} onPick={target => target && ws.doc.transact(() => targetBlock.set('ref', target), LOCAL)} />)
  const pickFile = (targetBlock = m) => {
    const inp = document.createElement('input'); inp.type = 'file'
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return
      if (f.size > 8 * 1024 * 1024) { ui.toast(t('block.fileTooBig')); return }
      try {
        const fid = await ws.addFile(f.name, f.type, new Uint8Array(await f.arrayBuffer()))
        ws.doc.transact(() => targetBlock.set('ref', fid), LOCAL)
      } catch (e) { ui.toast(e.message) }
    }
    inp.click()
  }
  const setType = (nt, block = m) => {
    ws.doc.transact(() => {
      block.set('type', nt)
      if (nt === 'columns' && !block.get('text2')) block.set('text2', new Y.Text())
    }, LOCAL)
    if (nt === 'pagelink') pickPage(block); else if (nt === 'file') pickFile(block)
  }
  const showTypes = (element, query, insert, command) => {
    const bounds = element.getBoundingClientRect()
    ui.showMenu(bounds.left, bounds.bottom + 4, [], <BlockCommands query={query} choose={kind => {
      ui.closeMenu()
      if (insert) {
        const index = ws.blockItems(pageId).findIndex(item => item.block === m)
        if (index < 0) return
        const added = ws.addBlock(pageId, index + 1)
        setType(kind, added)
        if (!NO_TEXT.includes(kind)) api.focusBlock(index + 1, 'start')
      } else {
        ws.doc.transact(() => { if (ytext.toString().startsWith(command)) ytext.delete(0, command.length) }, LOCAL)
        element.value = ytext.toString()
        element.dispatchEvent(new Event('autosize'))
        setType(kind)
        if (!NO_TEXT.includes(kind)) element.focus()
      }
    }} />)
  }
  const ph = { text: t('block.phText'), h1: t('block.phH1'), h2: t('block.phH2'), h3: t('block.phH3'), equation: 'E = mc^2', callout: t('block.phCallout') }[type] || ''

  const onInput = e => {
    const ta = e.currentTarget; const v = ta.value
    if (type !== 'text') return
    if (/^\/[\p{L}\p{N} -]*$/u.test(v)) { showTypes(ta, v.slice(1), false, v); return }
    if (v === '@') { ws.doc.transact(() => { ytext.delete(0, ytext.length) }, LOCAL); ta.value = ''; setType('pagelink'); return }
    for (const [pre, nt] of MD) {
      if (v.startsWith(pre) && ta.selectionStart === pre.length) {
        ws.doc.transact(() => { ytext.delete(0, pre.length) }, LOCAL)
        ta.value = v.slice(pre.length); ta.setSelectionRange(0, 0)
        setType(nt); return
      }
    }
  }

  const onKeyDown = ev => {
    const ta = ev.currentTarget; const i = api.idx(m)
    if (ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) { ev.preventDefault(); api.move(m, ev.key === 'ArrowUp' ? -1 : 1); return }
    if (ev.key === 'Enter' && !ev.shiftKey && type !== 'code' && type !== 'equation' && !ev.nativeEvent.isComposing) {
      ev.preventDefault()
      const v = ta.value; const pos = ta.selectionStart
      if (['bullet', 'todo', 'quote', 'callout'].includes(type) && v === '') { setType('text'); return }
      const tail = v.slice(ta.selectionEnd)
      ws.doc.transact(() => { ytext.delete(pos, ytext.length - pos) }, LOCAL)
      ta.value = v.slice(0, pos); ta.dispatchEvent(new Event('autosize'))
      ws.addBlock(pageId, i + 1, type === 'bullet' || type === 'todo' ? type : 'text', tail)
      api.focusBlock(i + 1, 0)
    } else if (ev.key === 'Backspace' && ta.selectionStart === 0 && ta.selectionEnd === 0) {
      if (type !== 'text') { ev.preventDefault(); setType('text') } else if (i > 0) {
        const prev = arr.get(i - 1)
        if (NO_TEXT.includes(prev.get('type'))) { ev.preventDefault(); ws.removeBlock(pageId, i - 1); return }
        ev.preventDefault()
        const pt = prev.get('text'); const plen = pt.length
        ws.doc.transact(() => { if (ytext.length) pt.insert(plen, ytext.toString()); ws.removeBlock(pageId, i) }, LOCAL)
        api.focusBlock(i - 1, plen)
      }
    } else if (ev.key === 'ArrowUp' && ta.selectionStart === 0 && i > 0 && !ev.shiftKey) { ev.preventDefault(); api.focusBlock(i - 1, 'end', -1) }
    else if (ev.key === 'ArrowDown' && ta.selectionEnd === ta.value.length && i < arr.length - 1 && !ev.shiftKey) { ev.preventDefault(); api.focusBlock(i + 1, 0, 1) }
    else if (ev.key === 'Tab' && type === 'code') {
      ev.preventDefault(); const p = ta.selectionStart
      ws.doc.transact(() => { ytext.insert(p, '  ') }, LOCAL); ta.value = ytext.toString(); ta.setSelectionRange(p + 2, p + 2); ta.dispatchEvent(new Event('autosize'))
    }
  }

  const handleMenu = e => {
    const i = api.idx(m)
    ui.showMenu(e.clientX, e.clientY, [
      ...BLOCK_TYPES.map(([bt, l]) => { const Icon = BLOCK_ICONS[bt]; return { label: <><Icon size={15} />{t(l)}</>, run: () => setType(bt) } }), '-',
      { label: t('block.up'), run: () => api.move(m, -1) },
      { label: t('block.down'), run: () => api.move(m, 1) },
      { label: <span className="mi"><Trash2 size={16} />{t('block.delete')}</span>, danger: true, run: () => { ws.removeBlock(pageId, i); if (!arr.length) ws.addBlock(pageId, 0) } }
    ])
  }

  const ro = !!locked
  const ref = r => { if (r) api.refs.current.set(id, r); else api.refs.current.delete(id) }
  const area = (yt, extra) => <YTextarea ytext={yt} placeholder={ph} onInput={onInput} onKeyDown={onKeyDown} readOnly={ro} innerRef={extra || ref} />
  const target = type === 'pagelink' && m.get('ref') ? ws.nodeData(m.get('ref')) : null
  const fid = type === 'file' ? m.get('ref') : null
  const fm = fid ? ws.fileInfo(fid) : null
  const image = fm ? ws.fileUrl(fid) : ''

  return (
    <div className="block" data-type={type} data-checked={checked} data-bid={id} data-drop={api.drop?.block === m ? api.drop.side : undefined}
      onDragOver={event => api.dragOver(event, m)} onDrop={event => api.dropOn(event, m)}>
      {!ro && <div className="block-actions">
        <button className="tool" title={t('visual.addBlock')} aria-label={t('visual.addBlock')} onClick={event => showTypes(event.currentTarget, '', true)}><Plus size={15} /></button>
        <button className="tool handle" draggable onDragStart={event => api.startDrag(event, m)} onDragEnd={api.endDrag} title={t('block.options')} aria-label={t('block.options')} onClick={handleMenu}><GripVertical size={15} /></button>
      </div>}
      {type === 'bullet' && <span className="mark">•</span>}
      {type === 'callout' && <span className="mark"><Lightbulb size={16} /></span>}
      {type === 'todo' && <input type="checkbox" disabled={ro} checked={checked} onChange={e => ws.doc.transact(() => m.set('checked', e.target.checked), LOCAL)} />}
      {type === 'divider' && <hr />}
      {type === 'toc' && <Toc api={api} />}
      {type === 'pagelink' && (target
        ? <button className="plink" onClick={() => api.select && api.select(target.id)}><span><NodeIcon node={target} /></span>{target.title || t('common.untitled')}</button>
        : <button className="plink missing" onClick={() => !ro && pickPage()}>{m.get('ref') ? t('block.linkGone') : t('block.pickPage')}</button>)}
      {type === 'file' && (fm
        ? <>{image && <img className="fileImg" src={image} alt={fm.name} />}
          <button className="plink" onClick={() => ws.saveFile(fid).catch(e => ui.toast(e.message))}>{fm.name}</button></>
        : <button className="plink missing" onClick={() => !ro && pickFile()}>{t('block.pickFile')}</button>)}
      {type === 'equation' && <div className="eqWrap">{area(ytext)}<Equation ytext={ytext} /></div>}
      {type === 'columns' && (
        <div className="cols">
          {area(ytext)}
          {m.get('text2') && <YTextarea ytext={m.get('text2')} placeholder={ph} readOnly={ro} />}
        </div>
      )}
      {!NO_TEXT.includes(type) && type !== 'equation' && type !== 'columns' && area(ytext)}
    </div>
  )
}

function BlockCommands ({ query, choose }) {
  const t = useT()
  const [filter, setFilter] = useState(query)
  const [active, setActive] = useState(0)
  const rows = BLOCK_TYPES.filter(([kind, label]) => (kind + ' ' + t(label)).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))
  const key = event => {
    if (!rows.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation()
      setActive((active + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
    } else if (event.key === 'Enter') { event.preventDefault(); choose(rows[active][0]) }
  }
  useEffect(() => { document.getElementById('command-option-' + active)?.scrollIntoView({ block: 'nearest' }) }, [active])
  return <div className="block-command" data-ui="block-command">
    <input className="field command-query" autoFocus aria-label={t('visual.blockSearch')} placeholder={t('visual.blockSearch')} value={filter}
      role="combobox" aria-expanded="true" aria-controls="block-command-results" aria-autocomplete="list" aria-activedescendant={rows.length ? 'command-option-' + active : undefined}
      onChange={event => { setFilter(event.target.value); setActive(0) }} onKeyDown={key} />
    <div id="block-command-results" role="listbox" className="command-results">
      {!rows.length && <p className="dim small">{t('visual.emptyCommands')}</p>}
      {rows.map(([kind, label], i) => {
        const Icon = BLOCK_ICONS[kind]
        return <button key={kind} id={'command-option-' + i} type="button" role="option" aria-selected={i === active} aria-current={i === active}
          tabIndex={-1} onMouseDown={event => event.preventDefault()} onMouseMove={() => setActive(i)} onClick={() => choose(kind)}><Icon size={16} />{t(label)}</button>
      })}
    </div>
  </div>
}
