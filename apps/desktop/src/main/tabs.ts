import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { EventEmitter } from 'node:events'
import { clipboard, Menu, session, WebContentsView, type ContextMenuParams, type Session, type WebContents } from 'electron'
import type { TabInfo } from '@jackfruit/actuator'
import type { Rectangle } from './layout.js'
import { preloadPath } from './preload-path.js'
import { isAuthUrl } from './auth-hosts.js'
import { searchUrl, type SearchEngineId } from './search-url.js'
import type { ClosedTab, SessionTab } from './session-store.js'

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
  titleOverride?: string
  pinned?: boolean
  muted?: boolean
}

export class TabManager extends EventEmitter {
  private tabs: TabRecord[] = []
  activeId: string | null = null
  agentSessionId = randomUUID()
  closed: ClosedTab[] = []
  private pageBounds: Rectangle = { x: 0, y: 92, width: 800, height: 600 }
  private discardTimer: ReturnType<typeof setInterval> | null = null
  private zoomFactor = 1
  private searchEngine: SearchEngineId = 'google'
  private searchEngineCustom = ''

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

  setSearchEngine(engine: SearchEngineId, custom?: string): void {
    this.searchEngine = engine
    this.searchEngineCustom = custom || ''
  }

  list(): TabInfo[] {
    return this.tabs.map((t) => this.toInfo(t))
  }

  snapshot(): SessionTab[] {
    return this.tabs.map((t) => ({
      url: t.view && !t.view.webContents.isDestroyed() ? t.view.webContents.getURL() || t.url : t.url,
      title: t.titleOverride || t.title,
      pinned: Boolean(t.pinned),
      active: t.id === this.activeId
    }))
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

  webContentsForUrl(url: string): WebContents | null {
    const match = this.tabs.find((t) => {
      const u = t.view && !t.view.webContents.isDestroyed() ? t.view.webContents.getURL() : t.url
      return u === url || (url && u.startsWith(url.split('?')[0]))
    })
    if (!match?.view || match.view.webContents.isDestroyed()) return null
    return match.view.webContents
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

  create(
    url?: string,
    opts?: { agentGroup?: string; title?: string; pinned?: boolean; muted?: boolean; select?: boolean }
  ): TabInfo {
    const id = randomUUID()
    const target = url?.trim() ? this.normalizeUrl(url) : rendererFile('newtab.html')
    const tab: TabRecord = {
      id,
      view: null,
      url: target,
      title: opts?.title || (target.includes('settings.html') ? 'Settings' : 'New tab'),
      lastActive: Date.now(),
      agentGroup: opts?.agentGroup,
      pinned: opts?.pinned,
      muted: opts?.muted
    }
    this.tabs.push(tab)
    this.sortPinned()
    this.materialize(tab, target)
    if (opts?.select === false) {
      this.applyBounds()
    } else {
      this.select(id)
    }
    this.evictLive()
    this.emit('updated')
    return this.toInfo(tab)
  }

  restore(saved: SessionTab[]): void {
    if (!saved.length) {
      this.create()
      return
    }
    let activeId: string | null = null
    for (const s of saved) {
      const id = randomUUID()
      const tab: TabRecord = {
        id,
        view: null,
        url: s.url,
        title: s.title || s.url,
        lastActive: Date.now(),
        pinned: Boolean(s.pinned)
      }
      this.tabs.push(tab)
      if (s.active) activeId = id
    }
    this.sortPinned()
    this.select(activeId || this.tabs[0].id)
    this.emit('updated')
  }

  home(): void {
    this.navigate(rendererFile('newtab.html'))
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

  openSettings(section?: string): TabInfo {
    const base = rendererFile('settings.html')
    const url = section ? `${base}${base.includes('?') ? '&' : '?'}section=${encodeURIComponent(section)}` : base
    const existing = this.tabs.find((t) => t.url.includes('settings.html'))
    if (existing) {
      existing.url = url
      if (existing.view && !existing.view.webContents.isDestroyed()) void existing.view.webContents.loadURL(url)
      this.select(existing.id)
      return this.toInfo(existing)
    }
    return this.create(url, { title: 'Settings' })
  }

  openTable(file: string): TabInfo {
    const url = `${rendererFile('table.html')}?file=${encodeURIComponent(file)}`
    const existing = this.tabs.find((t) => t.url.includes('table.html') && t.url.includes(encodeURIComponent(file)))
    if (existing) {
      this.select(existing.id)
      return this.toInfo(existing)
    }
    return this.create(url, { title: file.split('/').pop() || 'Table' })
  }

  openDeck(file: string): TabInfo {
    const url = `${rendererFile('deck.html')}?file=${encodeURIComponent(file)}`
    const existing = this.tabs.find((t) => t.url.includes('deck.html') && t.url.includes(encodeURIComponent(file)))
    if (existing) {
      this.select(existing.id)
      return this.toInfo(existing)
    }
    return this.create(url, { title: file.split('/').pop() || 'Deck' })
  }

  setTitleOverride(id: string, title: string): void {
    const tab = this.get(id) || this.getActive()
    if (!tab) return
    tab.titleOverride = title
    tab.title = title
    this.emit('updated')
  }

  findInPage(text: string, options?: { forward?: boolean; findNext?: boolean; matchCase?: boolean }): number {
    const wc = this.activeWebContents()
    if (!wc || !text) return 0
    return wc.findInPage(text, options)
  }

  stopFindInPage(action: 'clearSelection' | 'keepSelection' | 'activateSelection' = 'clearSelection'): void {
    this.activeWebContents()?.stopFindInPage(action)
  }

  print(): void {
    this.activeWebContents()?.print({ silent: false, printBackground: true })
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
    this.pushClosed(tab)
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

  closeOthers(id: string): void {
    const keep = this.tabs.find((t) => t.id === id)
    if (!keep) return
    const rest = this.tabs.filter((t) => t.id !== id && !t.pinned)
    for (const t of rest) this.close(t.id)
  }

  reopenClosed(): TabInfo | null {
    const last = this.closed.shift()
    if (!last) return null
    return this.create(last.url, { title: last.title })
  }

  pin(id: string, pinned?: boolean): void {
    const tab = this.get(id)
    if (!tab) return
    tab.pinned = typeof pinned === 'boolean' ? pinned : !tab.pinned
    this.sortPinned()
    this.emit('updated')
  }

  mute(id: string, muted?: boolean): void {
    const tab = this.get(id)
    if (!tab) return
    tab.muted = typeof muted === 'boolean' ? muted : !tab.muted
    if (tab.view && !tab.view.webContents.isDestroyed()) tab.view.webContents.setAudioMuted(Boolean(tab.muted))
    this.emit('updated')
  }

  duplicate(id: string): TabInfo | null {
    const tab = this.get(id)
    if (!tab) return null
    const url = tab.view && !tab.view.webContents.isDestroyed() ? tab.view.webContents.getURL() : tab.url
    return this.create(url, { title: tab.title, muted: tab.muted })
  }

  showTabMenu(id: string): void {
    const tab = this.get(id)
    if (!tab) return
    Menu.buildFromTemplate([
      { label: tab.pinned ? 'Unpin' : 'Pin', click: () => this.pin(id) },
      { label: tab.muted ? 'Unmute' : 'Mute', click: () => this.mute(id) },
      { label: 'Duplicate', click: () => this.duplicate(id) },
      { type: 'separator' },
      { label: 'Close', click: () => this.close(id) },
      { label: 'Close others', click: () => this.closeOthers(id) }
    ]).popup()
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
      return searchUrl(this.searchEngine, trimmed, this.searchEngineCustom)
    }
    return `https://${trimmed}`
  }

  private pushClosed(tab: TabRecord): void {
    const url = tab.view && !tab.view.webContents.isDestroyed() ? tab.view.webContents.getURL() || tab.url : tab.url
    if (!url || url.includes('hud.html')) return
    if (url.includes('newtab.html') && this.tabs.length) return
    this.closed.unshift({ url, title: tab.titleOverride || tab.title || url })
    this.closed = this.closed.slice(0, 20)
  }

  private sortPinned(): void {
    const pinned = this.tabs.filter((t) => t.pinned)
    const rest = this.tabs.filter((t) => !t.pinned)
    this.tabs = [...pinned, ...rest]
  }

  private isReusable(url: string): boolean {
    return !url || url.includes('newtab.html') || url === 'about:blank'
  }

  private isLocalApp(url: string): boolean {
    return (
      url.includes('settings.html') ||
      url.includes('newtab.html') ||
      url.includes('table.html') ||
      url.includes('hud.html') ||
      url.includes('deck.html')
    )
  }

  private materialize(tab: TabRecord, url: string): void {
    const localApp = this.isLocalApp(url)
    const view = new WebContentsView({
      webPreferences: {
        session: this.browsingSession,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: true,
        ...(localApp ? { preload: preloadPath() } : {})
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
    view.webContents.setAudioMuted(Boolean(tab.muted))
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
      if (tab.id === this.activeId || !tab.view || tab.pinned) continue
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
      .filter((t) => t.id !== this.activeId && !t.pinned && !t.url.includes('settings.html'))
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
        if (!tab.titleOverride) tab.title = wc.getTitle() || tab.title
      }
      void this.emit('updated')
    }
    wc.on('page-title-updated', bump)
    wc.on('page-favicon-updated', (_e, urls) => {
      tab.favicon = urls[0]
      bump()
    })
    wc.on('did-navigate', () => {
      bump()
      this.emit('visit', { url: tab.url, title: tab.titleOverride || tab.title })
    })
    wc.on('did-navigate-in-page', () => {
      bump()
      this.emit('visit', { url: tab.url, title: tab.titleOverride || tab.title })
    })
    wc.on('did-start-loading', bump)
    wc.on('did-stop-loading', bump)
    wc.on('did-fail-load', bump)
    wc.on('found-in-page', (_e, result) => {
      this.emit('found-in-page', result)
    })
    wc.on('did-finish-load', () => {
      bump()
      this.emit('visit', { url: tab.url, title: tab.titleOverride || tab.title })
      this.emit('page-ready', { url: tab.url, title: tab.title })
    })
    wc.on('context-menu', (_e, params) => {
      this.showPageMenu(tab, wc, params)
    })
    this.attachWindowOpenHandler(wc)
    wc.on('destroyed', () => {
      tab.view = null
    })
  }

  private showPageMenu(
    tab: TabRecord,
    wc: WebContents,
    params: ContextMenuParams
  ): void {
    const template: Electron.MenuItemConstructorOptions[] = []
    if (params.linkURL) {
      template.push(
        {
          label: 'Open link in new tab',
          click: () => this.create(params.linkURL)
        },
        {
          label: 'Copy link',
          click: () => clipboard.writeText(params.linkURL)
        }
      )
    }
    if (params.srcURL && params.mediaType === 'image') {
      template.push({
        label: 'Save image',
        click: () => this.browsingSession.downloadURL(params.srcURL)
      })
    }
    if (params.selectionText) {
      template.push({ role: 'copy' }, { label: 'Search for “' + params.selectionText.slice(0, 24) + '”', click: () => this.create(this.normalizeUrl(params.selectionText)) })
    }
    template.push(
      { type: 'separator' },
      { role: 'reload' },
      {
        label: 'Inspect',
        click: () => {
          if (!tab.view) return
          wc.inspectElement(params.x, params.y)
        }
      }
    )
    Menu.buildFromTemplate(template.filter((i, idx, arr) => !(i.type === 'separator' && (idx === 0 || arr[idx - 1]?.type === 'separator')))).popup()
  }

  /** Allow real popups (OAuth/sign-in) so window.opener + cookies stay intact. */
  private attachWindowOpenHandler(wc: WebContents): void {
    wc.setWindowOpenHandler(({ url }) => {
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
      title: tab.titleOverride || (wc ? wc.getTitle() || tab.title : tab.title),
      favicon: tab.favicon,
      active: tab.id === this.activeId,
      canGoBack: Boolean(wc?.navigationHistory?.canGoBack()),
      canGoForward: Boolean(wc?.navigationHistory?.canGoForward()),
      agentGroup: tab.agentGroup,
      pinned: Boolean(tab.pinned),
      muted: Boolean(tab.muted)
    }
  }
}

export function browsingSession(): Session {
  return session.fromPartition('persist:jackfruit')
}

export function ephemeralSession(kind: 'private' | 'tor'): Session {
  return session.fromPartition(`temp:jackfruit-${kind}-${randomUUID()}`)
}
