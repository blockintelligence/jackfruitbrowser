import { createHash } from 'node:crypto'
import { Notification, WebContentsView, type BaseWindow, type Session } from 'electron'
import type { AppSettings, PageWatchRoutine } from './settings.js'

export class RoutineScheduler {
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private getSettings: () => AppSettings,
    private persist: () => Promise<void>,
    private onAlert: (payload: { title: string; body: string; url: string }) => void,
    private snapshotText: (url: string) => Promise<string>
  ) {}

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.tick(), 60_000)
    void this.tick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private async tick(): Promise<void> {
    const settings = this.getSettings()
    const now = Date.now()
    let dirty = false
    for (const routine of settings.routines) {
      if (!routine.enabled) continue
      const interval = Math.max(60_000, routine.intervalMs || 15 * 60_000)
      if (routine.lastCheckedAt && now - routine.lastCheckedAt < interval) continue
      try {
        const text = await this.snapshotText(routine.url)
        const hash = createHash('sha256').update(text.slice(0, 400_000)).digest('hex')
        routine.lastCheckedAt = now
        dirty = true
        if (routine.lastHash && routine.lastHash !== hash) {
          const title = routine.name || 'Page changed'
          const body = `${routine.url} looks different.`
          this.onAlert({ title, body, url: routine.url })
          if (Notification.isSupported()) {
            new Notification({ title, body }).show()
          }
        }
        routine.lastHash = hash
      } catch {
        routine.lastCheckedAt = now
        dirty = true
      }
    }
    if (dirty) await this.persist()
  }
}

export async function snapshotViaFetch(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'JackfruitBrowser/0.1 page-watch' }
  })
  return res.text()
}

export async function snapshotViaHiddenView(sess: Session, url: string, host?: BaseWindow): Promise<string> {
  if (!/^https?:/i.test(url)) return snapshotViaFetch(url)
  const view = new WebContentsView({
    webPreferences: {
      session: sess,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: true
    }
  })
  try {
    view.setBounds({ x: -4000, y: -4000, width: 1024, height: 768 })
    host?.contentView.addChildView(view)
    await view.webContents.loadURL(url)
    await new Promise((r) => setTimeout(r, 2800))
    const text = await view.webContents.executeJavaScript(
      'document.documentElement ? document.documentElement.innerText : document.body && document.body.innerText || ""',
      true
    )
    return String(text || '')
  } finally {
    try {
      if (!view.webContents.isDestroyed()) view.webContents.close()
    } catch {
      /* ignore */
    }
  }
}

export function defaultRoutine(url: string, name?: string): PageWatchRoutine {
  return {
    id: Math.random().toString(36).slice(2),
    name: name || 'Page watch',
    url,
    enabled: true,
    intervalMs: 15 * 60_000,
    lastHash: '',
    lastCheckedAt: 0
  }
}
