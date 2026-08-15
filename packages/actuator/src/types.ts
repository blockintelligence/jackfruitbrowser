export interface TabInfo {
  id: string
  url: string
  title: string
  favicon?: string
  active: boolean
  canGoBack: boolean
  canGoForward: boolean
  agentGroup?: string
  pinned?: boolean
  muted?: boolean
}

export interface SnapshotNode {
  ref: string
  role: string
  name: string
  backendNodeId: number
  interactive: boolean
}

export interface SnapshotResult {
  url: string
  title: string
  tree: string
  refs: Record<string, SnapshotNode>
}

export interface CdpDriver {
  send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>
  executeJavaScript<T>(code: string, userGesture?: boolean): Promise<T>
  loadURL(url: string): Promise<void>
  goBack(): void
  goForward(): void
  reload(): void
  getURL(): string
  getTitle(): string
  capturePng(): Promise<Buffer>
  waitForLoad(timeoutMs?: number): Promise<void>
}

export interface ClickOptions {
  button?: 'left' | 'right' | 'middle'
  highlight?: boolean
}

export interface TypeOptions {
  submit?: boolean
  slowly?: boolean
}

export type ScrollDirection = 'up' | 'down' | 'left' | 'right'
