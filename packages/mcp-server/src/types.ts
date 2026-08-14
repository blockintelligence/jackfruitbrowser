import type { ScrollDirection, TabInfo } from '@jackfruit/actuator'

export interface ApprovalRequest {
  id: string
  tool: string
  summary: string
  destructive: boolean
}

export interface BrowserBackend {
  listTabs(): Promise<TabInfo[]>
  selectTab(id: string): Promise<TabInfo[]>
  newTab(url?: string): Promise<TabInfo>
  closeTab(id: string): Promise<TabInfo[]>
  navigate(url: string): Promise<string>
  back(): Promise<string>
  forward(): Promise<string>
  snapshot(): Promise<string>
  click(ref: string): Promise<string>
  type(ref: string, text: string, submit?: boolean): Promise<string>
  hover(ref: string): Promise<string>
  select(ref: string, value: string): Promise<string>
  scroll(direction: ScrollDirection, amount?: number, ref?: string): Promise<string>
  extract(instruction: string): Promise<string>
  screenshot(): Promise<{ mimeType: string; data: string }>
  waitFor(kind: 'load' | 'timeout', timeoutMs?: number): Promise<string>
  getPageContext(): Promise<{ url: string; title: string; snapshot: string }>
  requestApproval(req: Omit<ApprovalRequest, 'id'>): Promise<boolean>
}

export const TOOL_NAMES = [
  'browser_tabs',
  'browser_navigate',
  'browser_snapshot',
  'browser_click',
  'browser_type',
  'browser_select',
  'browser_scroll',
  'browser_hover',
  'browser_extract',
  'browser_screenshot',
  'browser_wait',
  'skill_summarize',
  'skill_extract',
  'skill_translate',
  'skill_explain'
] as const

export type ToolName = (typeof TOOL_NAMES)[number]
