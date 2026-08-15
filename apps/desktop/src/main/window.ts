import { BaseWindow, WebContentsView, type Session } from 'electron'
import { windowIconOption } from './app-icon'
import { Layout, type Rectangle } from './layout'
import { preloadPath } from './preload-path'
import { rendererFile, TabManager } from './tabs'

export type WindowKind = 'normal' | 'private' | 'tor'

function windowTint(kind: WindowKind): string {
  return kind === 'tor' ? '#1a1424' : kind === 'private' ? '#16141f' : '#1a1612'
}

export interface Shell {
  kind: WindowKind
  window: BaseWindow
  chrome: WebContentsView
  hud: WebContentsView
  tabs: TabManager
  layout: Layout
  session: Session
}

export { preloadPath }

export function restackShell(shell: Shell): void {
  const cv = shell.window.contentView
  if (shell.layout.chromeOverlay) {
    shell.chrome.setBackgroundColor('#00000000')
    cv.addChildView(shell.chrome)
    cv.addChildView(shell.hud)
    return
  }
  for (const info of shell.tabs.list()) {
    const rec = shell.tabs.get(info.id)
    if (rec?.view) cv.addChildView(rec.view)
  }
  cv.addChildView(shell.hud)
  shell.chrome.setBackgroundColor(windowTint(shell.kind))
}

export function createShell(session: Session, kind: WindowKind = 'normal'): Shell {
  const privateTint = windowTint(kind)
  const win = new BaseWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    title: kind === 'tor' ? 'Jackfruit (Tor)' : kind === 'private' ? 'Jackfruit (Private)' : 'Jackfruit Browser',
    backgroundColor: privateTint,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 14, y: 16 },
    ...windowIconOption(),
    ...(process.platform !== 'darwin'
      ? {
          titleBarOverlay: {
            color: privateTint,
            symbolColor: '#f4efe6',
            height: 40
          }
        }
      : {})
  })

  const chrome = new WebContentsView({
    webPreferences: {
      preload: preloadPath(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  chrome.setBackgroundColor(privateTint)
  win.contentView.addChildView(chrome)

  const hud = new WebContentsView({
    webPreferences: {
      preload: preloadPath(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  hud.setBackgroundColor('#00000000')
  win.contentView.addChildView(hud)
  void hud.webContents.loadURL(rendererFile('hud.html'))

  const shellBox: { current?: Shell } = {}
  const tabs = new TabManager(session, (view) => {
    win.contentView.addChildView(view)
    if (shellBox.current?.layout.chromeOverlay) restackShell(shellBox.current)
    else win.contentView.addChildView(hud)
  })

  let resizeTimer: ReturnType<typeof setTimeout> | null = null
  const layout = new Layout(
    () => win.getContentBounds(),
    (chromeBounds: Rectangle, page: Rectangle, hudBounds: Rectangle, _sidebar: number) => {
      chrome.setBounds(chromeBounds)
      tabs.setPageBounds(page)
      hud.setBounds(hudBounds)
      const showHud = hudBounds.width > 0 && hudBounds.height > 0
      if (typeof hud.setVisible === 'function') hud.setVisible(showHud)
      if (showHud) win.contentView.addChildView(hud)
    }
  )

  win.on('resize', () => {
    if (resizeTimer) clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => layout.relayout(), 16)
  })
  layout.relayout()

  void chrome.webContents.loadURL(rendererFile('chrome.html'))

  const shell: Shell = { kind, window: win, chrome, hud, tabs, layout, session }
  shellBox.current = shell
  return shell
}
