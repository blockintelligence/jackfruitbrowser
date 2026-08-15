import type { ScrollDirection, TabInfo } from '@jackfruit/actuator'

export interface ApprovalRequest {
  id: string
  tool: string
  summary: string
  destructive: boolean
}

export interface WorkspaceFileInfo {
  path: string
  name: string
  size: number
  updatedAt: number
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
  waitFor(kind: 'load' | 'timeout' | 'idle' | 'selector', timeoutMs?: number, selector?: string): Promise<string>
  getPageContext(): Promise<{ url: string; title: string; snapshot: string }>
  requestApproval(req: Omit<ApprovalRequest, 'id'>): Promise<boolean>
  workspaceList(): Promise<WorkspaceFileInfo[]>
  workspaceRead(path: string): Promise<string>
  workspaceWrite(path: string, content: string): Promise<string>
  extractToFile(format: 'md' | 'csv', filename?: string): Promise<string>
  extractTable(): Promise<string>
  memoryRead(path: string): Promise<string>
  memoryWrite(path: string, content: string): Promise<string>
  memorySearch(query: string): Promise<string>
  webSearch(query: string): Promise<string>
  watchPage(url?: string, name?: string): Promise<string>
  spawnSubagent(prompt: string, title?: string): Promise<string>
  mergeCsv?(): Promise<string>
  openDeck?(path: string): Promise<string>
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
  'browser_extract_to_file',
  'browser_extract_table',
  'workspace_list',
  'workspace_read',
  'workspace_write',
  'memory_read',
  'memory_write',
  'memory_search',
  'web_search',
  'page_watch',
  'spawn_subagent',
  'workspace_merge_csv',
  'workspace_open_deck',
  'skill_summarize',
  'skill_extract',
  'skill_translate',
  'skill_explain'
] as const

export type ToolName = (typeof TOOL_NAMES)[number]
