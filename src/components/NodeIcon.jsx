import React from 'react'
import {
  BookOpen, CalendarDays, Database, FileText, Folder, Gamepad2, Image, Kanban, Laptop,
  Library, NotebookPen, Palette, Puzzle, Rocket, ScrollText, Settings2, Volume2
} from 'lucide-react'
import { DEFAULT_ICONS, displayNodeIcon } from '../lib/node-icons'

const NODE_GLYPHS = new Map([
  ['folder', Folder], ['file-text', FileText], ['kanban', Kanban], ['database', Database],
  ['book-open', BookOpen], ['library', Library], ['rocket', Rocket], ['notebook-pen', NotebookPen],
  ['calendar-days', CalendarDays], ['gamepad-2', Gamepad2], ['palette', Palette], ['laptop', Laptop],
  ['volume-2', Volume2], ['scroll-text', ScrollText], ['settings-2', Settings2], ['image', Image],
  ['puzzle', Puzzle]
])

export const defaultNodeGlyph = type => NODE_GLYPHS.get(DEFAULT_ICONS[type].slice(7))

export default function NodeIcon ({ node, size = 16 }) {
  const value = displayNodeIcon(node)
  const Glyph = value.startsWith('lucide:') && NODE_GLYPHS.get(value.slice(7))
  if (Glyph) return <Glyph className="nodeGlyph" size={size} aria-hidden="true" />
  return <span className="nodeGlyph" aria-hidden="true">{value.startsWith('emoji:') ? value.slice(6) : value}</span>
}
