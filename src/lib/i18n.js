// Minimal i18n. Locale files live in src/locales/<code>.json (flat "dotted.key": "text with {vars}").
// To add a language: create src/locales/<code>.json (copy en.json), import it below and add it to LANGUAGES.
// Missing keys fall back to English, then to the key itself.
import en from '../locales/en.json'
import pt from '../locales/pt.json'
import es from '../locales/es.json'
import fr from '../locales/fr.json'
import de from '../locales/de.json'
import it from '../locales/it.json'
import zh from '../locales/zh.json'
import ja from '../locales/ja.json'

const DICTS = { en, pt, es, fr, de, it, zh, ja }

// [code, native name] — shown in Settings > Language
export const LANGUAGES = [['en', 'English'], ['pt', 'Português'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['zh', '中文'], ['ja', '日本語']]

let current = 'en'

// pref: 'auto' | language code
export function resolveLanguage (pref) {
  if (pref && pref !== 'auto' && DICTS[pref]) return pref
  const sys = (navigator.language || 'en').toLowerCase().split('-')[0]
  return DICTS[sys] ? sys : 'en'
}

export function setLanguage (pref) {
  current = resolveLanguage(pref)
  if (typeof document !== 'undefined') document.documentElement.lang = current
  return current
}

export const getLanguage = () => current

export function t (key, vars) {
  let s = (DICTS[current] && DICTS[current][key]) ?? DICTS.en[key] ?? key
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m))
  return s
}

export const matchesTranslation = (key, value) => Object.values(DICTS).some(dict => dict[key] === value)
