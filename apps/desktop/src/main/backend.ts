import { randomUUID } from 'node:crypto'
import {
  click,
  extractPageText,
  formatSnapshot,
  isDestructiveName,
  isFileInputRole,
  isPaymentUrl,
  screenshotPngBase64,
  scroll,
  selectOption,
  snapshot,
  typeText,
  hover,
  waitForLoad,
  type ScrollDirection
} from '@jackfruit/actuator'
import type { ApprovalRequest, BrowserBackend } from '@jackfruit/mcp-server'
import { ElectronCdpDriver } from './driver.js'
import type { TabManager } from './tabs.js'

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

export class ElectronBrowserBackend implements BrowserBackend {
  constructor(
    private readonly tabs: TabManager,
    private readonly approvals: ApprovalHub
  ) {}

  private driver() {
    const wc = this.tabs.activeWebContents()
    if (!wc) throw new Error('No active tab')
    return new ElectronCdpDriver(wc)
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
    if (isPaymentUrl(url)) {
      const ok = await this.approvals.request({
        tool: 'browser_navigate',
        summary: 'Jack wants to open a payment page. Allow this step?',
        destructive: true
      })
      if (!ok) return 'Navigation rejected by user'
    }
    this.tabs.navigate(url)
    const active = this.tabs.getActive()
    if (active) active.agentGroup = this.tabs.agentSessionId
    await this.driver().waitForLoad()
    return `Navigated to ${this.driver().getURL()}`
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
    const result = await snapshot(this.driver())
    return formatSnapshot(result)
  }

  async click(ref: string) {
    const driver = this.driver()
    const snap = await snapshot(driver)
    const node = snap.refs[ref]
    if (node && (isDestructiveName(node.name, node.role) || isFileInputRole(node.role, node.name))) {
      const ok = await this.approvals.request({
        tool: 'browser_click',
        summary: `Jack wants to click “${node.name || 'this control'}”. Allow this step?`,
        destructive: true
      })
      if (!ok) return 'Click rejected by user'
    }
    const result = await click(driver, ref)
    return result.message
  }

  async type(ref: string, text: string, submit?: boolean) {
    const driver = this.driver()
    if (submit && isPaymentUrl(driver.getURL())) {
      const ok = await this.approvals.request({
        tool: 'browser_type',
        summary: 'Jack wants to submit a form on this page. Allow this step?',
        destructive: true
      })
      if (!ok) return 'Submit rejected by user'
    }
    const result = await typeText(driver, ref, text, { submit })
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

  async waitFor(kind: 'load' | 'timeout', timeoutMs?: number) {
    if (kind === 'timeout') {
      await new Promise((r) => setTimeout(r, timeoutMs ?? 1000))
      return `Waited ${timeoutMs ?? 1000}ms`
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
}
