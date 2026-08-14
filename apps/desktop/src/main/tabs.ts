import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { EventEmitter } from 'node:events'
import { session, WebContentsView, type Session, type WebContents } from 'electron'
import type { TabInfo } from '@jackfruit/actuator'
import type { Rectangle } from './layout.js'

export const MAX_LIVE_TABS = 8
export const DISCARD_AFTER_MS = 5 * 60 * 1000

export function rendererFile(page: string): string {
  if (process.env.ELECTRON_RENDERER_URL) {
    return `${process.env.ELECTRON_RENDERER_URL}/${page}`
  }
  return pathToFileURL(join(__dirname, `../renderer/${page}`)).href
}

export interface TabRecord {
  id: string
  view: WebContentsView | null
  url: string
  title: string
  favicon?: string
  lastActive: number
}

export class TabManager extends EventEmitter {
  private tabs: TabRecord[] = []
  activeId: string | null = null
  private pageBounds: Rectangle = { x: 0, y: 92, width: 800, height: 600 }
  private discardTimer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly browsingSession: Session,
    private readonly addView: (view: WebContentsView) => void
  ) {
    super()
    this.discardTimer = setInterval(() => this.discardIdle(), 30_000)
  }

  dispose(): void {
    if (this.discardTimer) clearInterval(this.discardTimer)
  }

  getSession(): Session {
    return this.browsingSession
  }

  list(): TabInfo[] {
    return this.tabs.map((t) => this.toInfo(t))
  }

  getActive(): TabRecord | null {
    return this.tabs.find((t) => t.id === this.activeId) ?? this.tabs[0] ?? null
  }

  get(id: string): TabRecord | undefined {
    return this.tabs.find((t) => t.id === id)
  }

  activeWebContents(): WebContents | null {
    const tab = this.getActive()
    if (!tab?.view || tab.view.webContents.isDestroyed()) return null
    return tab.view.webContents
  }

  setPageBounds(bounds: Rectangle): void {
    this.pageBounds = bounds
    this.applyBounds()
  }

  create(url?: string): TabInfo {
    const id = randomUUID()
    const target = url?.trim() ? this.normalizeUrl(url) : rendererFile('newtab.html')
    const tab: TabRecord = {
      id,
      view: null,
      url: target,
      title: 'New tab',
      lastActive: Date.now()
    }
    this.tabs.push(tab)
    this.materialize(tab, target)
    this.select(id)
    this.evictLive()
    this.emit('updated')
    return this.toInfo(tab)
  }

  select(id: string): void {
    const tab = this.get(id)
    if (!tab) return
    if (!tab.view) this.materialize(tab, tab.url)
    this.activeId = id
    tab.lastActive = Date.now()
    this.applyBounds()
    this.emit('updated')
  }

  close(id: string): void {
    const idx = this.tabs.findIndex((t) => t.id === id)
    if (idx < 0) return
    const [tab] = this.tabs.splice(idx, 1)
    this.destroyView(tab)
    if (this.activeId === id) {
      const next = this.tabs[idx] ?? this.tabs[idx - 1]
      this.activeId = next?.id ?? null
      if (next && !next.view) this.materialize(next, next.url)
    }
    if (!this.tabs.length) this.create()
    this.applyBounds()
    this.emit('updated')
  }

  navigate(url: string): void {
    const tab = this.getActive()
    if (!tab) return
    const target = this.normalizeUrl(url)
    tab.url = target
    if (!tab.view) this.materialize(tab, target)
    else void tab.view.webContents.loadURL(target)
  }

  back(): void {
    this.activeWebContents()?.goBack()
  }

  forward(): void {
    this.activeWebContents()?.goForward()
  }

  reload(): void {
    this.activeWebContents()?.reload()
  }

  detachDebugger(): void {
    const wc = this.activeWebContents()
    if (wc?.debugger.isAttached()) {
      try {
        wc.debugger.detach()
      } catch {
        /* ignore */
      }
    }
  }

  normalizeUrl(input: string): string {
    const trimmed = input.trim()
    if (!trimmed) return rendererFile('newtab.html')
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('file:') || trimmed.startsWith('data:')) {
      return trimmed
    }
    if (trimmed.startsWith('localhost') || /^\d+\.\d+\.\d+\.\d+/.test(trimmed)) {
      return `http://${trimmed}`
    }
    if (trimmed.includes(' ') || !trimmed.includes('.')) {
      return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`
    }
    return `https://${trimmed}`
  }

  private materialize(tab: TabRecord, url: string): void {
    const view = new WebContentsView({
      webPreferences: {
        session: this.browsingSession,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: true
      }
    })
    view.setBackgroundColor('#f6f1e4')
    try {
      view.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    } catch {
      /* ignore */
    }
    this.addView(view)
    tab.view = view
    this.bind(tab, view.webContents)
    void view.webContents.loadURL(url)
  }

  private destroyView(tab: TabRecord): void {
    if (!tab.view) return
    try {
      if (!tab.view.webContents.isDestroyed()) {
        tab.url = tab.view.webContents.getURL() || tab.url
        tab.title = tab.view.webContents.getTitle() || tab.title
        tab.view.webContents.close()
      }
    } catch {
      /* ignore */
    }
    tab.view = null
  }

  private discardIdle(): void {
    const now = Date.now()
    for (const tab of this.tabs) {
      if (tab.id === this.activeId || !tab.view) continue
      if (now - tab.lastActive > DISCARD_AFTER_MS) this.destroyView(tab)
    }
    this.evictLive()
    this.emit('updated')
  }

  private evictLive(): void {
    const live = this.tabs.filter((t) => t.view)
    if (live.length <= MAX_LIVE_TABS) return
    live
      .filter((t) => t.id !== this.activeId)
      .sort((a, b) => a.lastActive - b.lastActive)
      .slice(0, live.length - MAX_LIVE_TABS)
      .forEach((t) => this.destroyView(t))
  }

  private applyBounds(): void {
    for (const tab of this.tabs) {
      if (!tab.view) continue
      if (tab.id === this.activeId) {
        tab.view.setBounds(this.pageBounds)
        if (typeof tab.view.setVisible === 'function') tab.view.setVisible(true)
      } else if (typeof tab.view.setVisible === 'function') {
        tab.view.setVisible(false)
      }
    }
  }

  private bind(tab: TabRecord, wc: WebContents): void {
    const bump = (): void => {
      if (!wc.isDestroyed()) {
        tab.url = wc.getURL() || tab.url
        tab.title = wc.getTitle() || tab.title
      }
      void this.emit('updated')
    }
    wc.on('page-title-updated', bump)
    wc.on('page-favicon-updated', (_e, urls) => {
      tab.favicon = urls[0]
      bump()
    })
    wc.on('did-navigate', bump)
    wc.on('did-navigate-in-page', bump)
    wc.on('did-start-loading', bump)
    wc.on('did-stop-loading', bump)
    wc.on('did-fail-load', bump)
    wc.setWindowOpenHandler(({ url }) => {
      this.create(url)
      return { action: 'deny' }
    })
    wc.on('destroyed', () => {
      tab.view = null
    })
  }

  private toInfo(tab: TabRecord): TabInfo {
    const wc = tab.view && !tab.view.webContents.isDestroyed() ? tab.view.webContents : null
    return {
      id: tab.id,
      url: wc ? wc.getURL() : tab.url,
      title: wc ? wc.getTitle() || tab.title : tab.title,
      favicon: tab.favicon,
      active: tab.id === this.activeId,
      canGoBack: Boolean(wc?.navigationHistory?.canGoBack()),
      canGoForward: Boolean(wc?.navigationHistory?.canGoForward())
    }
  }
}

export function browsingSession(): Session {
  return session.fromPartition('persist:jackfruit')
}

export function ephemeralSession(kind: 'private' | 'tor'): Session {
  return session.fromPartition(`temp:jackfruit-${kind}-${randomUUID()}`)
}
