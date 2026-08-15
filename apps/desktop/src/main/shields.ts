import { dialog, net, webContents, type OnBeforeRequestListenerDetails, type Session, type WebContents } from 'electron'
import { join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { ShieldsMode, ShieldsSiteConfig, ShieldsStats } from './settings'
import { isAuthHost, isAuthRelated, isAuthUrl } from './auth-hosts'

const LISTS = [
  'https://easylist.to/easylist/easylist.txt',
  'https://easylist.to/easylist/easyprivacy.txt'
]

const FINGERPRINT_SRC = `'use strict';
(() => {
  const noise = () => (Math.random() - 0.5) * 0.002;
  try {
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      const ctx = this.getContext('2d');
      if (ctx && this.width && this.height) {
        const img = ctx.getImageData(0, 0, 1, 1);
        img.data[0] = (img.data[0] + (noise() > 0 ? 1 : 0)) & 255;
        ctx.putImageData(img, 0, 0);
      }
      return toDataURL.apply(this, args);
    };
    Object.defineProperty(navigator, 'plugins', { get: () => [] });
    Object.defineProperty(navigator, 'mimeTypes', { get: () => [] });
  } catch (e) {}
})();
`

export type ShieldsListener = (stats: ShieldsStats) => void

type GhostyEngine = {
  match: (req: any) => { match: boolean; filter?: { toString?: () => string } }
}

export class ShieldsEngine {
  private stats: ShieldsStats = { blocked: 0, ads: 0, trackers: 0 }
  private lastPush = 0
  private pending: ShieldsStats | null = null
  private listeners = new Set<ShieldsListener>()
  aggressive = false
  sites: Record<string, ShieldsSiteConfig> = {}
  private ghosty: GhostyEngine | null = null
  private fromElectron: ((details: OnBeforeRequestListenerDetails) => unknown) | null = null
  private userData = ''
  private httpsFallbacks = new Map<number, string>()
  private skipHttpsUpgrade = new Set<number>()

  onStats(listener: ShieldsListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getStats(): ShieldsStats {
    return { ...this.stats }
  }

  configure(opts: { mode: ShieldsMode; sites: Record<string, ShieldsSiteConfig> }): void {
    this.aggressive = opts.mode === 'aggressive'
    this.sites = opts.sites
  }

  hostEnabled(url: string): boolean {
    try {
      const host = new URL(url).hostname
      const site = this.sites[host]
      if (site && site.enabled === false) return false
      return true
    } catch {
      return true
    }
  }

  async attach(ses: Session, userData: string): Promise<void> {
    this.userData = userData
    ses.setPermissionRequestHandler(async (wc, permission, callback) => {
      // OAuth / sign-in flows need these without a modal interrupt.
      if (
        permission === 'clipboard-sanitized-write' ||
        permission === 'fullscreen' ||
        permission === 'clipboard-read' ||
        permission === 'storage-access' ||
        permission === 'window-management'
      ) {
        callback(true)
        return
      }
      const sensitive = new Set([
        'geolocation',
        'media',
        'notifications',
        'midi',
        'midiSysex',
        'pointerLock',
        'display-capture'
      ])
      if (sensitive.has(permission)) {
        const r = await dialog.showMessageBox({
          type: 'question',
          buttons: ['Block', 'Allow'],
          defaultId: 0,
          cancelId: 0,
          message: `This site wants “${permission}”.`,
          detail: (wc as WebContents).getURL?.() || ''
        })
        callback(r.response === 1)
        return
      }
      callback(true)
    })

    await this.loadGhostery(userData)

    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
      const headers: Record<string, string> = { ...details.requestHeaders, DNT: '1' }
      try {
        const dest = new URL(details.url)
        const ref = headers.Referer || headers.referer
        const authFlow = isAuthRelated(details.url, ref)
        if (ref && !authFlow) {
          const origin = new URL(ref)
          if (origin.hostname !== dest.hostname) {
            // Soften referrer for privacy, but never strip cookies in standard mode -
            // LinkedIn ↔ Google OAuth needs third-party cookies to complete.
            headers.Referer = `${origin.protocol}//${origin.host}/`
            if (this.aggressive && details.resourceType !== 'mainFrame' && !isAuthHost(dest.hostname)) {
              delete headers.Cookie
              delete headers.cookie
            }
          }
        }
      } catch {
        /* ignore */
      }
      cb({ requestHeaders: headers })
    })

    ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
      const headers = { ...(details.responseHeaders || {}) }
      // Only strip third-party Set-Cookie in aggressive mode, and never for auth hosts.
      if (
        this.aggressive &&
        details.resourceType !== 'mainFrame' &&
        isThirdParty(details.url, details.referrer) &&
        !isAuthRelated(details.url, details.referrer)
      ) {
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase() === 'set-cookie') delete headers[key]
        }
      }
      cb({ responseHeaders: headers })
    })

    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
      if (!this.hostEnabled(details.url)) {
        cb({})
        return
      }
      try {
        const u = new URL(details.url)
        const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
        const wcId = details.webContentsId ?? 0
        if (details.resourceType === 'mainFrame' && u.protocol === 'http:' && !local) {
          if (wcId && this.skipHttpsUpgrade.has(wcId)) {
            this.skipHttpsUpgrade.delete(wcId)
            cb({})
            return
          }
          u.protocol = 'https:'
          if (wcId) this.httpsFallbacks.set(wcId, details.url)
          cb({ redirectURL: u.toString() })
          return
        }
        // Never block OAuth / SSO endpoints (EasyPrivacy often flags Google auth pixels).
        if (isAuthUrl(details.url) || isAuthRelated(details.url, details.referrer)) {
          cb({})
          return
        }
        if (this.ghosty) {
          const raw = this.fromElectron ? this.fromElectron(details) : { url: details.url, type: details.resourceType }
          const hit = this.ghosty.match(raw as never)
          if (hit.match) {
            const text = hit.filter?.toString?.() || details.url
            this.bump(/easyprivacy|tracker|analytics|pixel/i.test(text) ? 'trackers' : 'ads')
            cb({ cancel: true })
            return
          }
        }
        if (this.aggressive && (details.resourceType === 'script' || details.resourceType === 'subFrame')) {
          if (isThirdParty(details.url, details.referrer) && !isAuthRelated(details.url, details.referrer)) {
            this.bump(details.resourceType === 'script' ? 'ads' : 'trackers')
            cb({ cancel: true })
            return
          }
        }
      } catch {
        /* ignore */
      }
      cb({})
    })

    ses.webRequest.onErrorOccurred({ urls: ['http://*/*', 'https://*/*'] }, (details) => {
      if (details.resourceType !== 'mainFrame') return
      if (details.error === 'net::ERR_ABORTED') return
      const wcId = details.webContentsId
      if (typeof wcId !== 'number') return
      const original = this.httpsFallbacks.get(wcId)
      if (!original) return
      this.httpsFallbacks.delete(wcId)
      this.skipHttpsUpgrade.add(wcId)
      const wc = webContents.fromId(wcId)
      if (wc && !wc.isDestroyed()) void wc.loadURL(original)
    })

    ses.webRequest.onCompleted({ urls: ['http://*/*', 'https://*/*'] }, (details) => {
      if (details.resourceType === 'mainFrame' && details.statusCode < 400 && typeof details.webContentsId === 'number') {
        this.httpsFallbacks.delete(details.webContentsId)
      }
    })
  }

  async setFingerprintPreload(ses: Session, enable: boolean): Promise<void> {
    if (!enable) {
      ses.setPreloads([])
      return
    }
    const dir = join(this.userData || '.', 'shields')
    await mkdir(dir, { recursive: true })
    const dest = join(dir, 'fingerprint-preload.js')
    await writeFile(dest, FINGERPRINT_SRC, 'utf8')
    ses.setPreloads([dest])
  }

  bump(kind: 'ads' | 'trackers' = 'trackers'): void {
    this.stats.blocked += 1
    this.stats[kind] += 1
    const now = Date.now()
    if (now - this.lastPush < 250) {
      this.pending = { ...this.stats }
      return
    }
    this.lastPush = now
    this.pending = null
    for (const l of this.listeners) l({ ...this.stats })
  }

  flush(): void {
    if (!this.pending) return
    for (const l of this.listeners) l(this.pending)
    this.pending = null
    this.lastPush = Date.now()
  }

  private async loadGhostery(userData: string): Promise<void> {
    try {
      const mod = await import('@ghostery/adblocker-electron')
      const dir = join(userData, 'shields')
      await mkdir(dir, { recursive: true })
      const cachePath = join(dir, 'engine.bin')
      const fetchFn = ((url: string | URL) => net.fetch(String(url))) as unknown as typeof fetch
      const blocker = await mod.ElectronBlocker.fromLists(
        fetchFn,
        LISTS,
        { enableCompression: true },
        {
          path: cachePath,
          read: async (p: string) => readFile(p),
          write: async (p: string, data: Uint8Array) => writeFile(p, data)
        }
      )
      this.fromElectron = (details) => mod.fromElectronDetails(details)
      this.ghosty = blocker as unknown as GhostyEngine
    } catch (err) {
      console.warn('Ghostery blocker unavailable, using cookie/HTTPS shields only', err)
    }
  }
}

function isThirdParty(url: string, referrer?: string): boolean {
  if (!referrer) return false
  try {
    return new URL(url).hostname !== new URL(referrer).hostname
  } catch {
    return false
  }
}
