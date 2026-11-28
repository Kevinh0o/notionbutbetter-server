export const COLORS = ['#ff7a7a', '#ffb86b', '#f6e05e', '#7be0a0', '#6bd6e6', '#7aa7ff', '#c39bff', '#ff8ad8']
export const A = { settings: null, legacy: [], projectsDir: '', configFile: '' }

export async function initAppData () {
  const data = await window.nbb.catalog()
  Object.assign(A, data)
}

export function saveProfile () {
  const { name, color } = A.settings.profile
  return window.nbb.profile(name, color)
}

export function rememberProject (project) {
  const at = A.settings.projects.findIndex(p => p.id === project.id)
  if (at < 0) A.settings.projects.push(project)
  else A.settings.projects[at] = project
}
