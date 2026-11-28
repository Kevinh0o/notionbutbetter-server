import { matchesTranslation } from './i18n'

// Values stored in the existing shared icon string.
export const DEFAULT_ICONS = {
  folder: 'lucide:folder', page: 'lucide:file-text', board: 'lucide:kanban', database: 'lucide:database'
}

export const SEED_ICONS = {
  welcome: ['👋', 'book-open'], docs: ['📚', 'library'], projects: ['🚀', 'rocket'],
  notes: ['📝', 'notebook-pen'], meetings: ['🗓️', 'calendar-days'], gameDesign: ['🎮', 'gamepad-2'],
  art: ['🎨', 'palette'], code: ['💻', 'laptop'], audio: ['🔊', 'volume-2'],
  gdd: ['📜', 'scroll-text'], mechanics: ['⚙️', 'settings-2'], references: ['🖼️', 'image'],
  architecture: ['🧩', 'puzzle']
}

const OLD_DEFAULTS = { folder: '📁', page: '📄', board: '✅', database: '🗃️' }

export function displayNodeIcon ({ type, icon, title }) {
  if (typeof icon !== 'string' || !icon || icon === OLD_DEFAULTS[type]) return DEFAULT_ICONS[type] || DEFAULT_ICONS.page
  for (const [key, [oldIcon, name]] of Object.entries(SEED_ICONS)) {
    if (icon === oldIcon && matchesTranslation('seed.' + key, title)) return 'lucide:' + name
  }
  return icon
}

const LEGACY_ICONS = new Set([...Object.values(OLD_DEFAULTS), ...Object.values(SEED_ICONS).map(([icon]) => icon)])

export const customEmojiIcon = value => LEGACY_ICONS.has(value) ? 'emoji:' + value : value
