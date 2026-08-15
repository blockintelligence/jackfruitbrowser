import type { ScrollDirection, TabInfo } from '@jackfruit/actuator'
import type { BrowserBackend } from './types.js'

async function rpc<T>(url: string, token: string, method: string, args?: unknown): Promise<T> {
  const res = await fetch(`${url.replace(/\/$/, '')}/rpc`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ method, args: args ?? {} })
  })
  const json = (await res.json()) as { result?: T; error?: string }
  if (!res.ok) throw new Error(json.error || `RPC ${method} failed: ${res.status}`)
  return json.result as T
}

export function createRemoteBackend(url: string, token: string): BrowserBackend {
  const call = <T>(method: string, args?: unknown) => rpc<T>(url, token, method, args)
  return {
    listTabs: () => call<TabInfo[]>('listTabs'),
    selectTab: (id) => call('selectTab', { id }),
    newTab: (urlArg) => call('newTab', { url: urlArg }),
    closeTab: (id) => call('closeTab', { id }),
    navigate: (target) => call('navigate', { url: target }),
    back: () => call('back'),
    forward: () => call('forward'),
    snapshot: () => call('snapshot'),
    click: (ref) => call('click', { ref }),
    type: (ref, text, submit) => call('type', { ref, text, submit }),
    hover: (ref) => call('hover', { ref }),
    select: (ref, value) => call('select', { ref, value }),
    scroll: (direction: ScrollDirection, amount, ref) => call('scroll', { direction, amount, ref }),
    extract: (instruction) => call('extract', { instruction }),
    screenshot: () => call('screenshot'),
    waitFor: (kind, timeoutMs, selector) => call('waitFor', { kind, timeoutMs, selector }),
    getPageContext: () => call('getPageContext'),
    requestApproval: async () => true,
    workspaceList: () => call('workspaceList'),
    workspaceRead: (path) => call('workspaceRead', { path }),
    workspaceWrite: (path, content) => call('workspaceWrite', { path, content }),
    extractToFile: (format, filename) => call('extractToFile', { format, filename }),
    extractTable: () => call('extractTable'),
    memoryRead: (path) => call('memoryRead', { path }),
    memoryWrite: (path, content) => call('memoryWrite', { path, content }),
    memorySearch: (query) => call('memorySearch', { query }),
    webSearch: (query) => call('webSearch', { query }),
    watchPage: (url, name) => call('watchPage', { url, name }),
    spawnSubagent: (prompt, title) => call('spawnSubagent', { prompt, title }),
    mergeCsv: () => call('mergeCsv'),
    openDeck: (path) => call('openDeck', { path })
  }
}
