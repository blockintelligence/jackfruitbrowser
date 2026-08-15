import type { ScrollDirection } from '@jackfruit/actuator'
import type { BrowserBackend } from './types.js'

export type RpcMethod =
  | 'listTabs'
  | 'selectTab'
  | 'newTab'
  | 'closeTab'
  | 'navigate'
  | 'back'
  | 'forward'
  | 'snapshot'
  | 'click'
  | 'type'
  | 'hover'
  | 'select'
  | 'scroll'
  | 'extract'
  | 'screenshot'
  | 'waitFor'
  | 'getPageContext'
  | 'workspaceList'
  | 'workspaceRead'
  | 'workspaceWrite'
  | 'extractToFile'
  | 'extractTable'
  | 'memoryRead'
  | 'memoryWrite'
  | 'memorySearch'
  | 'webSearch'
  | 'watchPage'
  | 'spawnSubagent'
  | 'mergeCsv'
  | 'openDeck'

export async function dispatchRpc(backend: BrowserBackend, method: RpcMethod, args: unknown): Promise<unknown> {
  const a = (args ?? {}) as Record<string, unknown>
  switch (method) {
    case 'listTabs':
      return backend.listTabs()
    case 'selectTab':
      return backend.selectTab(String(a.id))
    case 'newTab':
      return backend.newTab(a.url ? String(a.url) : undefined)
    case 'closeTab':
      return backend.closeTab(String(a.id))
    case 'navigate':
      return backend.navigate(String(a.url))
    case 'back':
      return backend.back()
    case 'forward':
      return backend.forward()
    case 'snapshot':
      return backend.snapshot()
    case 'click':
      return backend.click(String(a.ref))
    case 'type':
      return backend.type(String(a.ref), String(a.text), Boolean(a.submit))
    case 'hover':
      return backend.hover(String(a.ref))
    case 'select':
      return backend.select(String(a.ref), String(a.value))
    case 'scroll':
      return backend.scroll(
        (a.direction as ScrollDirection) || 'down',
        a.amount as number | undefined,
        a.ref ? String(a.ref) : undefined
      )
    case 'extract':
      return backend.extract(String(a.instruction || ''))
    case 'screenshot':
      return backend.screenshot()
    case 'waitFor':
      return backend.waitFor(
        (a.kind as 'load' | 'timeout' | 'idle' | 'selector') || 'load',
        a.timeoutMs as number | undefined,
        a.selector ? String(a.selector) : undefined
      )
    case 'getPageContext':
      return backend.getPageContext()
    case 'workspaceList':
      return backend.workspaceList()
    case 'workspaceRead':
      return backend.workspaceRead(String(a.path))
    case 'workspaceWrite':
      return backend.workspaceWrite(String(a.path), String(a.content ?? ''))
    case 'extractToFile':
      return backend.extractToFile((a.format as 'md' | 'csv') || 'md', a.filename ? String(a.filename) : undefined)
    case 'extractTable':
      return backend.extractTable()
    case 'memoryRead':
      return backend.memoryRead(String(a.path))
    case 'memoryWrite':
      return backend.memoryWrite(String(a.path), String(a.content ?? ''))
    case 'memorySearch':
      return backend.memorySearch(String(a.query || ''))
    case 'webSearch':
      return backend.webSearch(String(a.query || ''))
    case 'watchPage':
      return backend.watchPage(a.url ? String(a.url) : undefined, a.name ? String(a.name) : undefined)
    case 'spawnSubagent':
      return backend.spawnSubagent(String(a.prompt || ''), a.title ? String(a.title) : undefined)
    case 'mergeCsv':
      return backend.mergeCsv ? backend.mergeCsv() : 'Merge not available'
    case 'openDeck':
      return backend.openDeck ? backend.openDeck(String(a.path || '')) : 'Deck not available'
    default:
      throw new Error(`Unknown RPC method: ${method}`)
  }
}
