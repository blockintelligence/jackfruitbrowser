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
      return backend.waitFor((a.kind as 'load' | 'timeout') || 'load', a.timeoutMs as number | undefined)
    case 'getPageContext':
      return backend.getPageContext()
    default:
      throw new Error(`Unknown RPC method: ${method}`)
  }
}
