import type { CdpDriver } from '@jackfruit/actuator'
import type { WebContents } from 'electron'

export class ElectronCdpDriver implements CdpDriver {
  constructor(private readonly wc: WebContents) {}

  async send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.wc.debugger.isAttached()) {
      try {
        this.wc.debugger.attach('1.3')
      } catch {
        /* already attached */
      }
    }
    return this.wc.debugger.sendCommand(method, params) as Promise<T>
  }

  detach(): void {
    if (this.wc.debugger.isAttached()) {
      try {
        this.wc.debugger.detach()
      } catch {
        /* ignore */
      }
    }
  }

  executeJavaScript<T>(code: string, userGesture = true): Promise<T> {
    return this.wc.executeJavaScript(code, userGesture) as Promise<T>
  }

  async loadURL(url: string): Promise<void> {
    await this.wc.loadURL(url)
  }

  goBack(): void {
    this.wc.goBack()
  }

  goForward(): void {
    this.wc.goForward()
  }

  reload(): void {
    this.wc.reload()
  }

  getURL(): string {
    return this.wc.getURL()
  }

  getTitle(): string {
    return this.wc.getTitle()
  }

  async capturePng(): Promise<Buffer> {
    const img = await this.wc.capturePage()
    return Buffer.from(img.toPNG())
  }

  waitForLoad(timeoutMs = 15_000): Promise<void> {
    return new Promise((resolve) => {
      if (!this.wc.isLoading()) {
        resolve()
        return
      }
      const done = (): void => {
        this.wc.removeListener('did-finish-load', done)
        this.wc.removeListener('did-fail-load', done)
        resolve()
      }
      const timer = setTimeout(done, timeoutMs)
      const wrap = (): void => {
        clearTimeout(timer)
        done()
      }
      this.wc.once('did-finish-load', wrap)
      this.wc.once('did-fail-load', wrap)
    })
  }
}
