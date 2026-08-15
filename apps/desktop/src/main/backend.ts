import { randomUUID } from 'node:crypto'
import {
  click,
  extractPageText,
  formatSnapshot,
  isCheckpointUrl,
  isPasswordField,
  isSocialHost,
  jitterDelay,
  screenshotPngBase64,
  scroll,
  selectOption,
  snapshot,
  typeText,
  hover,
  waitForIdle,
  waitForLoad,
  waitForSelector,
  type ScrollDirection
} from '@jackfruit/actuator'
import type { ApprovalRequest, BrowserBackend, WorkspaceFileInfo } from '@jackfruit/mcp-server'
import {
  gateAction,
  HostRateCap,
  hostnameOf,
  type AgentTask,
  type AutomationMode,
  type HostAutomationPolicy
} from './automation-policy.js'
import { ElectronCdpDriver } from './driver.js'
import type { TabManager } from './tabs.js'
import type { DurableMemory } from './durable-memory.js'
import type { WorkspaceStore } from './workspace-store.js'

export type WaitKind = 'load' | 'timeout' | 'idle' | 'selector'

export interface BackendServices {
  workspace: WorkspaceStore
  memory: () => DurableMemory
  webSearch: (query: string) => Promise<string>
  watchPage: (url?: string, name?: string) => Promise<string>
  spawnSubagent: (prompt: string, title?: string) => Promise<string>
  openTable: (file: string) => void
  openDeck?: (file: string) => void
  mergeSubagentCsv?: () => Promise<string>
  getRunMode?: () => AutomationMode
  getHostPolicies?: () => Record<string, HostAutomationPolicy>
  updateTask?: (patch: Partial<AgentTask>) => void
  onCheckpoint?: (url: string) => Promise<void>
}

export class ApprovalHub {
  private pending = new Map<string, (allow: boolean) => void>()

  constructor(private readonly broadcast: (channel: string, payload: unknown) => void) {}

  request(req: Omit<ApprovalRequest, 'id'>): Promise<boolean> {
    const id = randomUUID()
    this.broadcast('approvals:request', { ...req, id })
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        resolve(false)
      }, 120_000)
      this.pending.set(id, (allow) => {
        clearTimeout(timer)
        resolve(allow)
      })
    })
  }

  resolve(id: string, allow: boolean): void {
    const fn = this.pending.get(id)
    if (!fn) return
    this.pending.delete(id)
    fn(allow)
  }
}

function slugFile(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'extract'
  )
}

function csvEscape(cell: string): string {
  if (/[",\n]/.test(cell)) return `"${cell.replaceAll('"', '""')}"`
  return cell
}

export class ElectronBrowserBackend implements BrowserBackend {
  private readonly rate = new HostRateCap()

  constructor(
    private readonly tabs: TabManager,
    private readonly approvals: ApprovalHub,
    private readonly services: BackendServices
  ) {}

  private driver() {
    const wc = this.tabs.activeWebContents()
    if (!wc) throw new Error('No active tab')
    return new ElectronCdpDriver(wc)
  }

  private runMode(): AutomationMode {
    return this.services.getRunMode?.() || 'permissioned'
  }

  private hosts(): Record<string, HostAutomationPolicy> {
    return this.services.getHostPolicies?.() || {}
  }

  private bumpTask(patch: Partial<AgentTask>): void {
    this.services.updateTask?.(patch)
  }

  private async checkpointIfNeeded(url: string): Promise<string | null> {
    if (!isCheckpointUrl(url)) return null
    this.bumpTask({
      status: 'paused',
      currentStep: 'Checkpoint — login or challenge wall',
      nextGated: 'Take over'
    })
    await this.approvals.request({
      tool: 'browser_navigate',
      summary: 'This looks like a login or challenge wall. Jack paused so you can take over.',
      destructive: true
    })
    await this.services.onCheckpoint?.(url)
    return 'Paused at a checkpoint. Take over, then send “continue” when the page is ready.'
  }

  private async pace(url: string, mode: AutomationMode): Promise<string | null> {
    const host = hostnameOf(url)
    if (!host) return null
    if (this.rate.hit(host, mode)) {
      this.bumpTask({
        status: 'paused',
        currentStep: `Rate limit on ${host}`,
        nextGated: 'Continue'
      })
      const ok = await this.approvals.request({
        tool: 'browser_click',
        summary: `Jack hit the per-minute cap on ${host}. Continue this run?`,
        destructive: false
      })
      if (!ok) return `Paused on ${host} (rate cap). Take over or send “continue”.`
      this.rate.reset(host)
      this.bumpTask({ status: 'running', nextGated: undefined })
    }
    if (mode === 'complete' && isSocialHost(url)) await jitterDelay(200, 800)
    return null
  }

  async listTabs() {
    return this.tabs.list()
  }

  async selectTab(id: string) {
    this.tabs.select(id)
    return this.tabs.list()
  }

  async newTab(url?: string) {
    if (url?.trim()) return this.tabs.openPreferActive(url, { agent: true })
    return this.tabs.create(undefined, { agentGroup: this.tabs.agentSessionId })
  }

  async closeTab(id: string) {
    this.tabs.close(id)
    return this.tabs.list()
  }

  async navigate(url: string) {
    const gate = gateAction({
      runMode: this.runMode(),
      url,
      hosts: this.hosts(),
      kind: 'navigate'
    })
    const blocked = await this.checkpointIfNeeded(url)
    if (blocked) return blocked
    if (gate.decision === 'ask') {
      this.bumpTask({ nextGated: `Open ${url}` })
      const ok = await this.approvals.request({
        tool: 'browser_navigate',
        summary:
          gate.reason === 'payment'
            ? 'Jack wants to open a payment page. Allow this step?'
            : `Jack wants to open ${url}. Allow this step?`,
        destructive: true
      })
      if (!ok) return 'Navigation rejected by user'
    }
    this.tabs.navigate(url)
    const active = this.tabs.getActive()
    if (active) active.agentGroup = this.tabs.agentSessionId
    await this.driver().waitForLoad()
    const landed = this.driver().getURL()
    const after = await this.checkpointIfNeeded(landed)
    if (after) return after
    this.bumpTask({ host: hostnameOf(landed), currentStep: `Opened ${hostnameOf(landed) || landed}` })
    return `Navigated to ${landed}`
  }

  async back() {
    this.tabs.back()
    return 'Went back'
  }

  async forward() {
    this.tabs.forward()
    return 'Went forward'
  }

  async snapshot() {
    const driver = this.driver()
    let result = await snapshot(driver)
    if (Object.keys(result.refs).length < 10) {
      await scroll(driver, 'down', 560).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 280))
      result = await snapshot(driver)
    }
    return formatSnapshot(result)
  }

  async click(ref: string) {
    const driver = this.driver()
    const snap = await snapshot(driver)
    const node = snap.refs[ref]
    const url = driver.getURL()
    const gate = gateAction({
      runMode: this.runMode(),
      url,
      hosts: this.hosts(),
      name: node?.name,
      role: node?.role,
      kind: 'click'
    })
    const wall = await this.checkpointIfNeeded(url)
    if (wall) return wall
    if (gate.decision === 'deny') {
      return `Blocked: ${node?.name || 'that control'} is outbound and denied for ${hostnameOf(url)}.`
    }
    if (gate.decision === 'ask') {
      this.bumpTask({ nextGated: node?.name || 'click' })
      const ok = await this.approvals.request({
        tool: 'browser_click',
        summary:
          gate.reason === 'outbound'
            ? `Jack wants to ${node?.name || 'send / connect'}. This always needs your OK.`
            : `Jack wants to click “${node?.name || 'this control'}”. Allow this step?`,
        destructive: true
      })
      if (!ok) return 'Click rejected by user'
      this.bumpTask({ nextGated: undefined })
    }
    const paced = await this.pace(url, gate.mode)
    if (paced) return paced
    const result = await click(driver, ref)
    this.bumpTask({ currentStep: result.message, host: hostnameOf(driver.getURL()) })
    return result.message
  }

  async type(ref: string, text: string, submit?: boolean) {
    const driver = this.driver()
    const snap = await snapshot(driver)
    const node = snap.refs[ref]
    const url = driver.getURL()
    if (node && isPasswordField(node.name, node.role)) {
      this.bumpTask({ nextGated: 'password field' })
      const ok = await this.approvals.request({
        tool: 'browser_type',
        summary: 'Jack wants to type into a password field. Allow this step?',
        destructive: true
      })
      if (!ok) return 'Typing rejected by user'
    }
    const gate = gateAction({
      runMode: this.runMode(),
      url,
      hosts: this.hosts(),
      name: node?.name,
      role: node?.role,
      kind: submit ? 'submit' : 'type'
    })
    if (gate.decision === 'deny') {
      return `Blocked outbound send on ${hostnameOf(url)}.`
    }
    if (gate.decision === 'ask') {
      this.bumpTask({ nextGated: submit ? 'submit form' : node?.name || 'type' })
      const ok = await this.approvals.request({
        tool: 'browser_type',
        summary: submit
          ? 'Jack wants to submit a form on this page. Allow this step?'
          : `Jack wants to type into “${node?.name || 'this field'}”. Allow this step?`,
        destructive: true
      })
      if (!ok) return 'Submit rejected by user'
      this.bumpTask({ nextGated: undefined })
    }
    const paced = await this.pace(url, gate.mode)
    if (paced) return paced
    const result = await typeText(driver, ref, text, { submit })
    this.bumpTask({ currentStep: result.message })
    return result.message
  }

  async hover(ref: string) {
    return hover(this.driver(), ref)
  }

  async select(ref: string, value: string) {
    return selectOption(this.driver(), ref, value)
  }

  async scroll(direction: ScrollDirection, amount?: number, ref?: string) {
    return scroll(this.driver(), direction, amount, ref)
  }

  async extract(instruction: string) {
    return extractPageText(this.driver(), instruction)
  }

  async screenshot() {
    return screenshotPngBase64(this.driver())
  }

  async waitFor(kind: WaitKind, timeoutMs?: number, selector?: string) {
    if (kind === 'timeout') {
      await new Promise((r) => setTimeout(r, timeoutMs ?? 1000))
      return `Waited ${timeoutMs ?? 1000}ms`
    }
    if (kind === 'idle') return waitForIdle(this.driver(), timeoutMs)
    if (kind === 'selector') {
      if (!selector) return 'selector is required for wait kind “selector”'
      return waitForSelector(this.driver(), selector, timeoutMs)
    }
    return waitForLoad(this.driver(), timeoutMs)
  }

  async getPageContext() {
    const driver = this.driver()
    const snap = await snapshot(driver)
    return { url: snap.url, title: snap.title, snapshot: formatSnapshot(snap) }
  }

  async requestApproval(req: Omit<ApprovalRequest, 'id'>) {
    return this.approvals.request(req)
  }

  async workspaceList(): Promise<WorkspaceFileInfo[]> {
    return this.services.workspace.list()
  }

  async workspaceRead(path: string): Promise<string> {
    return this.services.workspace.read(path)
  }

  async workspaceWrite(path: string, content: string): Promise<string> {
    const written = await this.services.workspace.write(path, content)
    if (/\.(csv|md)$/i.test(path)) this.bumpTask({ artifactPath: written || path })
    return written
  }

  async extractToFile(format: 'md' | 'csv', filename?: string): Promise<string> {
    const text = await this.extract(format === 'csv' ? 'tabular data as CSV' : 'main content')
    const active = this.tabs.getActive()
    const base = filename || `${slugFile(active?.title || 'page')}-${Date.now()}.${format}`
    const path = await this.services.workspace.write(base, text)
    if (format === 'csv') this.services.openTable(path)
    this.bumpTask({ artifactPath: path, currentStep: `Wrote workspace/${path}` })
    return `Wrote workspace/${path}`
  }

  async extractTable(): Promise<string> {
    const driver = this.driver()
    const tables = await driver.executeJavaScript<string[][][]>(`(() => {
      const tables = [...document.querySelectorAll('table')];
      return tables.slice(0, 8).map((t) =>
        [...t.querySelectorAll('tr')].map((tr) =>
          [...tr.querySelectorAll('th,td')].map((c) => (c.innerText || '').trim())
        ).filter((r) => r.some(Boolean))
      ).filter((t) => t.length);
    })()`)
    if (!tables?.length) {
      return this.extractToFile('csv')
    }
    const rows = tables[0]
    const csv = rows.map((r) => r.map(csvEscape).join(',')).join('\n')
    const title = this.tabs.getActive()?.title || 'table'
    const path = await this.services.workspace.write(`${slugFile(title)}-${Date.now()}.csv`, csv)
    this.services.openTable(path)
    this.bumpTask({
      artifactPath: path,
      done: rows.length,
      total: Math.max(rows.length, 1),
      currentStep: `Extracted ${rows.length} rows`
    })
    return `Extracted ${rows.length} rows to workspace/${path}`
  }

  async memoryRead(path: string): Promise<string> {
    return this.services.memory().read(path)
  }

  async memoryWrite(path: string, content: string): Promise<string> {
    return this.services.memory().write(path, content)
  }

  async memorySearch(query: string): Promise<string> {
    return this.services.memory().search(query)
  }

  async webSearch(query: string): Promise<string> {
    return this.services.webSearch(query)
  }

  async watchPage(url?: string, name?: string): Promise<string> {
    return this.services.watchPage(url, name)
  }

  async spawnSubagent(prompt: string, title?: string): Promise<string> {
    return this.services.spawnSubagent(prompt, title)
  }

  async mergeCsv(): Promise<string> {
    if (!this.services.mergeSubagentCsv) return 'No merge'
    const dest = await this.services.mergeSubagentCsv()
    if (dest) this.bumpTask({ artifactPath: dest })
    return dest ? `Merged table workspace/${dest}` : 'No sub-agent CSVs to merge'
  }

  async openDeck(path: string): Promise<string> {
    this.services.openDeck?.(path)
    return `Opened deck ${path}`
  }
}
