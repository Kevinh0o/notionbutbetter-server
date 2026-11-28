// USER SETTINGS  (easy to edit by humans AND by AI)
// ---------------------------------------------------------------------------
// File on disk:  <userData>/config.json   (open it from Settings > Advanced)
// - It is reloaded LIVE when saved from outside (text editor, Claude, etc.).
// - Missing keys use the value from DEFAULT_CONFIG. Invalid values are ignored.
// - To ADD a new setting: 1) put it in DEFAULT_CONFIG, 2) describe it in CONFIG_FIELDS
//   (the Settings screen is generated from there), 3) apply it in applyConfig() or read it with useConfig().
//   Labels are i18n keys: add them to every file in src/locales/.
import { A } from './appdata'
import { LANGUAGES } from './i18n'

export const DEFAULT_CONFIG = {
  language: 'auto', // 'auto' (system language) | 'en' | 'pt' | 'es' | 'fr' | 'de' | 'it' | 'zh' | 'ja'
  theme: 'light', // 'dark' | 'light' | 'system'
  accentColor: '#35695c',
  fontSize: 14, // px, general interface
  fontFamily: '', // empty = Segoe UI. e.g. "Inter, sans-serif"
  density: 'comfortable', // 'comfortable' | 'compact'
  sidebarWidth: 252, // px
  pageWidth: 720, // px, max width of page text
  editorFontSize: 16, // px, block text
  showPeopleSection: true,
  confirmDelete: true,
  reopenLastProject: true, // on launch, reopen the project you were in (zero clicks)
  defaultTemplate: 'default', // 'default' | 'gamedev' | 'blank'
  defaultBoardView: 'kanban', // 'kanban' | 'list'
  // Overrides theme colors. Keys: bg bg2 bg3 hover hover2 line text dim sel danger
  colors: { dark: {}, light: {} },
  // Free CSS applied last. e.g. ".trow { font-size: 15px }"
  customCss: ''
}

// Field descriptions: they generate the Settings screen and the "AI prompt".
// section/label/option labels are i18n keys. An option is [value, labelKey, isRawText?].
export const CONFIG_FIELDS = [
  { section: 'sec.language', key: 'language', label: 'cfg.language', type: 'select', options: [['auto', 'opt.auto'], ...LANGUAGES.map(l => [l[0], l[1], true])] },
  { section: 'sec.appearance', key: 'theme', label: 'cfg.theme', type: 'select', options: [['dark', 'opt.dark'], ['light', 'opt.light'], ['system', 'opt.system']] },
  { section: 'sec.appearance', key: 'accentColor', label: 'cfg.accentColor', type: 'color' },
  { section: 'sec.appearance', key: 'fontSize', label: 'cfg.fontSize', type: 'range', min: 11, max: 20, step: 1, unit: 'px' },
  { section: 'sec.appearance', key: 'fontFamily', label: 'cfg.fontFamily', type: 'text', placeholder: 'cfg.fontFamilyPh' },
  { section: 'sec.appearance', key: 'density', label: 'cfg.density', type: 'select', options: [['comfortable', 'opt.comfortable'], ['compact', 'opt.compact']] },
  { section: 'sec.layout', key: 'sidebarWidth', label: 'cfg.sidebarWidth', type: 'range', min: 200, max: 460, step: 10, unit: 'px' },
  { section: 'sec.layout', key: 'pageWidth', label: 'cfg.pageWidth', type: 'range', min: 560, max: 1400, step: 20, unit: 'px' },
  { section: 'sec.layout', key: 'showPeopleSection', label: 'cfg.showPeopleSection', type: 'bool' },
  { section: 'sec.editor', key: 'editorFontSize', label: 'cfg.editorFontSize', type: 'range', min: 12, max: 24, step: 1, unit: 'px' },
  { section: 'sec.behavior', key: 'confirmDelete', label: 'cfg.confirmDelete', type: 'bool' },
  { section: 'sec.behavior', key: 'reopenLastProject', label: 'cfg.reopenLastProject', type: 'bool' },
  { section: 'sec.behavior', key: 'defaultTemplate', label: 'cfg.defaultTemplate', type: 'select', options: [['default', 'tpl.default'], ['gamedev', 'tpl.gamedev'], ['blank', 'tpl.blank']] },
  { section: 'sec.behavior', key: 'defaultBoardView', label: 'cfg.defaultBoardView', type: 'select', options: [['kanban', 'opt.kanban'], ['list', 'opt.list']] }
]

export const COLOR_TOKENS = ['bg', 'bg2', 'bg3', 'hover', 'hover2', 'line', 'text', 'dim', 'sel', 'danger']

export const configFile = () => A.configFile

// validates a raw object against DEFAULT_CONFIG / CONFIG_FIELDS; always returns a complete, valid config
function sanitize (raw) {
  const out = JSON.parse(JSON.stringify(DEFAULT_CONFIG))
  if (!raw || typeof raw !== 'object') return out
  for (const k of Object.keys(DEFAULT_CONFIG)) {
    if (!(k in raw)) continue
    const d = DEFAULT_CONFIG[k]; const v = raw[k]
    if (k === 'colors') {
      for (const th of ['dark', 'light']) if (v && typeof v[th] === 'object') out.colors[th] = { ...v[th] }
    } else if (typeof v === typeof d) out[k] = v
  }
  for (const f of CONFIG_FIELDS) {
    if (f.type === 'select' && !f.options.some(o => o[0] === out[f.key])) out[f.key] = DEFAULT_CONFIG[f.key]
    if (f.type === 'range') out[f.key] = Math.min(f.max, Math.max(f.min, Number(out[f.key]) || DEFAULT_CONFIG[f.key]))
  }
  return out
}

export async function loadConfig () {
  const text = await window.nbb.config()
  if (text !== null) {
    try { return parseConfigText(text) } catch (e) { console.warn(e.message); return sanitize(null) }
  }
  await writeConfig(DEFAULT_CONFIG)
  return sanitize(null)
}

export async function writeConfig (cfg) {
  const text = JSON.stringify({ _readme: "Edit this file to customize NotionButBetter.", ...cfg }, null, 2)
  await window.nbb.writeConfig(text)
  return text
}

export const parseConfigText = text => sanitize(JSON.parse(text))

let lastKeys = []
export function applyConfig (cfg) {
  const root = document.documentElement
  const theme = cfg.theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : cfg.theme
  root.dataset.theme = theme
  root.dataset.density = cfg.density
  const s = root.style
  lastKeys.forEach(k => s.removeProperty(k))
  lastKeys = []
  const set = (k, v) => { s.setProperty(k, v); lastKeys.push(k) }
  set('--accent', cfg.accentColor)
  set('--font-size', cfg.fontSize + 'px')
  set('--editor-fs', cfg.editorFontSize + 'px')
  set('--sidebar-w', cfg.sidebarWidth + 'px')
  set('--page-w', cfg.pageWidth + 'px')
  if (cfg.fontFamily.trim()) set('--font', cfg.fontFamily)
  for (const [k, v] of Object.entries(cfg.colors[theme] || {})) if (COLOR_TOKENS.includes(k) && typeof v === 'string') set('--' + k, v)
  let st = document.getElementById('nbb-custom-css')
  if (!st) { st = document.createElement('style'); st.id = 'nbb-custom-css'; document.head.append(st) }
  st.textContent = cfg.customCss || ''
}

// Text ready to paste into an AI (Claude, etc.). Intentionally English-only.
export function aiPrompt () {
  const lines = CONFIG_FIELDS.map(f => `- ${f.key}${f.options ? ': ' + f.options.map(o => o[0]).join(' | ') : f.type === 'range' ? `: number ${f.min}-${f.max}` : f.type === 'bool' ? ': true | false' : f.type === 'color' ? ': "#rrggbb"' : ': string'}`)
  return `I want to customize NotionButBetter. Edit this JSON file (the app reloads it live when saved):
${configFile()}

Available keys:
${lines.join('\n')}
- colors.dark / colors.light: override theme colors. Tokens: ${COLOR_TOKENS.join(', ')} (CSS values, e.g. "#101820")
- customCss: free CSS applied last (useful classes: .side .trow .tree .page .block .tcard .col .btn .menu .modal)

Keep the JSON valid and do not remove the "_readme" key. The source code is documented in CLAUDE.md.

What I want to change: `
}
