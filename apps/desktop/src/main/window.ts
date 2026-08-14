import { BaseWindow, WebContentsView, type Session } from 'electron'
import { windowIconOption } from './app-icon'
import { Layout, type Rectangle } from './layout'
import { preloadPath } from './preload-path'
import { rendererFile, TabManager } from './tabs'

export type WindowKind = 'normal' | 'private' | 'tor'

export interface Shell {
  kind: WindowKind
  window: BaseWindow
  chrome: WebContentsView
  tabs: TabManager
  layout: Layout
  session: Session
}

export { preloadPath }

export function createShell(session: Session, kind: WindowKind = 'normal'): Shell {
  const privateTint = kind === 'tor' ? '#1a1424' : kind === 'private' ? '#16141f' : '#1a1612'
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

  const tabs = new TabManager(session, (view) => {
    win.contentView.addChildView(view)
  })

  let resizeTimer: ReturnType<typeof setTimeout> | null = null
  const layout = new Layout(
    () => win.getContentBounds(),
    (chromeBounds: Rectangle, page: Rectangle, _sidebar: number) => {
      chrome.setBounds(chromeBounds)
      tabs.setPageBounds(page)
    }
  )

  win.on('resize', () => {
    if (resizeTimer) clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => layout.relayout(), 16)
  })
  layout.relayout()

  void chrome.webContents.loadURL(rendererFile('chrome.html'))

  return { kind, window: win, chrome, tabs, layout, session }
}
