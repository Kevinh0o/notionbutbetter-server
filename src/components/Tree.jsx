import NodeIcon from './NodeIcon'
// Tree of folders/pages with icons, expand/collapse, menus and drag-and-drop.
import React, { useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Plus, MoreHorizontal } from 'lucide-react'
import { useT } from '../hooks'

export default function Tree ({ ws, online, current, select, expanded, setExp, newMenu, nodeMenu, pickIcon }) {
  const t = useT()
  const dragId = useRef(null)
  const [hint, setHint] = useState(null) // { id, zone }

  // top quarter = before, bottom quarter = after, middle = inside (boards cannot contain items)
  const zoneOf = (e, n) => {
    const r = e.currentTarget.getBoundingClientRect(); const y = (e.clientY - r.top) / r.height
    if (n.type === 'board' || n.type === 'database') return y < 0.5 ? 'before' : 'after'
    return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside'
  }
  const end = () => { dragId.current = null; setHint(null) }

  const rows = []
  const walk = (parent, depth) => {
    for (const n of ws.children(parent)) {
      const leaf = n.type === 'board' || n.type === 'database'
      const kids = leaf ? [] : ws.children(n.id)
      const open = expanded.has(n.id)
      const here = online.filter(u => u.page === n.id)
      rows.push(
        <div key={n.id} draggable
          className={'trow' + (n.id === current ? ' sel' : '') + (hint && hint.id === n.id ? ' drop-' + hint.zone : '')}
          style={{ '--tree-depth': depth }}
          onClick={() => { select(n.id); if (n.type === 'folder' && kids.length) setExp(s => s.add(n.id)) }}
          onContextMenu={e => { e.preventDefault(); nodeMenu(e.clientX, e.clientY, n) }}
          onDragStart={e => { dragId.current = n.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.id) }}
          onDragEnd={end}
          onDragOver={e => {
            const d = dragId.current
            if (!d || d === n.id || ws.isDescendant(n.id, d)) return
            e.preventDefault(); const z = zoneOf(e, n)
            if (!hint || hint.id !== n.id || hint.zone !== z) setHint({ id: n.id, zone: z })
          }}
          onDragLeave={() => setHint(h => (h && h.id === n.id ? null : h))}
          onDrop={e => {
            e.preventDefault(); e.stopPropagation()
            const d = dragId.current; if (!d) return
            const z = zoneOf(e, n); end()
            ws.moveNode(d, n.id, z)
            if (z === 'inside') setExp(s => s.add(n.id))
          }}>
          {kids.length ? <button className="chev" aria-expanded={open} aria-label={t(open ? 'visual.collapse' : 'visual.expand') + ': ' + n.title}
            onClick={e => { e.stopPropagation(); setExp(s => (s.has(n.id) ? s.delete(n.id) : s.add(n.id))) }}>{open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</button> : <span className="chev" />}
          <button className="ico" title={t('menu.icon')} onClick={e => { e.stopPropagation(); pickIcon(e.clientX, e.clientY, n.id) }}><NodeIcon node={n} /></button>
          <button className="tt" aria-current={n.id === current ? 'page' : undefined}>{n.title || t('common.untitled')}</button>
          <span className="dots">{here.map(u => <span key={u.id} className="dot" style={{ background: u.color }} title={u.name} />)}</span>
          <span className="acts">
            {!leaf && <button title={t('tree.newInside')} onClick={e => { e.stopPropagation(); newMenu(e.currentTarget.getBoundingClientRect().left, e.currentTarget.getBoundingClientRect().bottom, n.id) }}><Plus size={14} /></button>}
            <button title={t('tree.options')} onClick={e => { e.stopPropagation(); const bounds = e.currentTarget.getBoundingClientRect(); nodeMenu(bounds.left, bounds.bottom, n) }}><MoreHorizontal size={14} /></button>
          </span>
        </div>
      )
      if (open && kids.length) walk(n.id, depth + 1)
    }
  }
  walk(null, 0)

  return (
    <div className="tree" id="tree"
      onDragOver={e => { if (e.target === e.currentTarget && dragId.current) e.preventDefault() }}
      onDrop={e => { if (e.target === e.currentTarget && dragId.current) { const d = dragId.current; end(); ws.moveNode(d, null) } }}
      onContextMenu={e => { if (e.target === e.currentTarget) { e.preventDefault(); newMenu(e.clientX, e.clientY, null) } }}>
      {rows.length ? rows : <div className="empty">{t('tree.empty')}</div>}
    </div>
  )
}
