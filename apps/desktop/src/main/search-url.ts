export type SearchEngineId = 'google' | 'ddg' | 'bing' | 'custom'

export const SEARCH_TEMPLATES: Record<Exclude<SearchEngineId, 'custom'>, string> = {
  google: 'https://www.google.com/search?q=%s',
  ddg: 'https://duckduckgo.com/?q=%s',
  bing: 'https://www.bing.com/search?q=%s'
}

export function searchUrl(engine: SearchEngineId | undefined, query: string, custom?: string): string {
  const id = engine === 'ddg' || engine === 'bing' || engine === 'custom' ? engine : 'google'
  const template = id === 'custom' ? custom?.trim() || SEARCH_TEMPLATES.google : SEARCH_TEMPLATES[id]
  if (template.includes('%s')) return template.replace('%s', encodeURIComponent(query))
  const join = template.includes('?') ? '&q=' : '?q='
  return `${template}${template.endsWith('=') ? '' : join}${encodeURIComponent(query)}`
}
