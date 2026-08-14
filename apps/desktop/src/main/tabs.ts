import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { EventEmitter } from 'node:events'
import { session, WebContentsView, type Session, type WebContents } from 'electron'
import type { TabInfo } from '@jackfruit/actuator'
import type { Rectangle } from './layout.js'
import { preloadPath } from './preload-path.js'
import { isAuthUrl } from './auth-hosts.js'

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
  agentGroup?: string
}

export class TabManager extends EventEmitter {
  private tabs: TabRecord[] = []
  activeId: string | null = null
  agentSessionId = randomUUID()
  private pageBounds: Rectangle = { x: 0, y: 92, width: 800, height: 600 }
  private discardTimer: ReturnType<typeof setInterval> | null = null
  private zoomFactor = 1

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

  setZoomFactor(factor: number): void {
    this.zoomFactor = Math.min(3, Math.max(0.5, factor))
    for (const tab of this.tabs) {
      if (tab.view && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.setZoomFactor(this.zoomFactor)
      }
    }
  }

  getZoomFactor(): number {
    return this.zoomFactor
  }

  newAgentSession(): string {
    this.agentSessionId = randomUUID()
    return this.agentSessionId
  }

  create(url?: string, opts?: { agentGroup?: string; title?: string }): TabInfo {
    const id = randomUUID()
    const target = url?.trim() ? this.normalizeUrl(url) : rendererFile('newtab.html')
    const tab: TabRecord = {
      id,
      view: null,
      url: target,
      title: opts?.title || (target.includes('settings.html') ? 'Settings' : 'New tab'),
      lastActive: Date.now(),
      agentGroup: opts?.agentGroup
    }
    this.tabs.push(tab)
    this.materialize(tab, target)
    this.select(id)
    this.evictLive()
    this.emit('updated')
    return this.toInfo(tab)
  }

  /** Prefer navigating a blank/new-tab instead of spawning another live view. */
  openPreferActive(url: string, opts?: { agent?: boolean }): TabInfo {
    const target = this.normalizeUrl(url)
    const active = this.getActive()
    const group = opts?.agent ? this.agentSessionId : undefined
    if (active && this.isReusable(active.url)) {
      if (group) active.agentGroup = group
      active.url = target
      if (!active.view) this.materialize(active, target)
      else void active.view.webContents.loadURL(target)
      this.emit('updated')
      return this.toInfo(active)
    }
    return this.create(target, { agentGroup: group })
  }

  openSettings(): TabInfo {
    const existing = this.tabs.find((t) => t.url.includes('settings.html'))
    if (existing) {
      this.select(existing.id)
      return this.toInfo(existing)
    }
    return this.create(rendererFile('settings.html'), { title: 'Settings' })
  }

  closeAgentTabs(group = this.agentSessionId): void {
    const ids = this.tabs.filter((t) => t.agentGroup === group).map((t) => t.id)
    for (const id of ids) this.close(id)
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

  private isReusable(url: string): boolean {
    return !url || url.includes('newtab.html') || url === 'about:blank'
  }

  private materialize(tab: TabRecord, url: string): void {
    const localApp = url.includes('settings.html') || url.includes('newtab.html')
    const view = new WebContentsView({
      webPreferences: {
        session: this.browsingSession,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: true,
        ...(url.includes('settings.html') ? { preload: preloadPath() } : {})
      }
    })
    view.setBackgroundColor(url.includes('settings.html') ? '#14110e' : localApp ? '#f6f1e4' : '#f6f1e4')
    try {
      view.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    } catch {
      /* ignore */
    }
    this.addView(view)
    tab.view = view
    this.bind(tab, view.webContents)
    view.webContents.setZoomFactor(this.zoomFactor)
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
      if (tab.url.includes('settings.html')) continue
      if (now - tab.lastActive > DISCARD_AFTER_MS) this.destroyView(tab)
    }
    this.evictLive()
    this.emit('updated')
  }

  private evictLive(): void {
    const live = this.tabs.filter((t) => t.view)
    if (live.length <= MAX_LIVE_TABS) return
    live
      .filter((t) => t.id !== this.activeId && !t.url.includes('settings.html'))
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
    this.attachWindowOpenHandler(wc)
    wc.on('destroyed', () => {
      tab.view = null
    })
  }

  /** Allow real popups (OAuth/sign-in) so window.opener + cookies stay intact. */
  private attachWindowOpenHandler(wc: WebContents): void {
    wc.setWindowOpenHandler(({ url }) => {
      // Prefer a real popup for auth; still allow other popups for sign-in UX.
      const auth = !url || url === 'about:blank' || isAuthUrl(url)
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: auth ? 560 : 900,
          height: auth ? 740 : 700,
          minWidth: 380,
          minHeight: 480,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          title: auth ? 'Sign in' : 'Jackfruit',
          webPreferences: {
            session: this.browsingSession,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false
          }
        }
      }
    })

    wc.on('did-create-window', (child) => {
      try {
        child.setMenuBarVisibility(false)
        if (!child.webContents.isDestroyed()) {
          child.webContents.setZoomFactor(this.zoomFactor)
          this.attachWindowOpenHandler(child.webContents)
        }
      } catch {
        /* ignore */
      }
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
      canGoForward: Boolean(wc?.navigationHistory?.canGoForward()),
      agentGroup: tab.agentGroup
    }
  }
}

export function browsingSession(): Session {
  return session.fromPartition('persist:jackfruit')
}

export function ephemeralSession(kind: 'private' | 'tor'): Session {
  return session.fromPartition(`temp:jackfruit-${kind}-${randomUUID()}`)
}
