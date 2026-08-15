import { copyFile, mkdtemp, readFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { dialog, type Session } from 'electron'
import type { BookmarkStore } from './bookmarks.js'
import type { VisitStore } from './visits.js'

const execFileAsync = promisify(execFile)

export interface ImportResult {
  bookmarks: number
  visits: number
  cookies: number
  warnings: string[]
}

function chromeBookmarkDir(osHome: string): string[] {
  if (process.platform === 'darwin') {
    return [
      join(osHome, 'Library/Application Support/Google/Chrome/Default/Bookmarks'),
      join(osHome, 'Library/Application Support/Google/Chrome/Profile 1/Bookmarks'),
      join(osHome, 'Library/Application Support/Chromium/Default/Bookmarks'),
      join(osHome, 'Library/Application Support/Microsoft Edge/Default/Bookmarks')
    ]
  }
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || join(osHome, 'AppData/Local')
    return [
      join(local, 'Google/Chrome/User Data/Default/Bookmarks'),
      join(local, 'Microsoft/Edge/User Data/Default/Bookmarks')
    ]
  }
  return [
    join(osHome, '.config/google-chrome/Default/Bookmarks'),
    join(osHome, '.config/chromium/Default/Bookmarks')
  ]
}

function chromeHistoryPaths(osHome: string): string[] {
  return chromeBookmarkDir(osHome).map((p) => p.replace(/Bookmarks$/, 'History'))
}

interface ChromeNode {
  type?: string
  name?: string
  url?: string
  children?: ChromeNode[]
}

function flattenChrome(nodes: ChromeNode[] | undefined, folder: string, out: Array<{ title: string; url: string; folder: string }>): void {
  for (const n of nodes || []) {
    if (n.type === 'url' && n.url) out.push({ title: n.name || n.url, url: n.url, folder })
    else if (n.children) flattenChrome(n.children, n.name || folder, out)
  }
}

export async function importChromeBookmarksFile(file: string): Promise<Array<{ title: string; url: string; folder: string }>> {
  const raw = JSON.parse(await readFile(file, 'utf8')) as { roots?: Record<string, ChromeNode> }
  const out: Array<{ title: string; url: string; folder: string }> = []
  for (const [key, node] of Object.entries(raw.roots || {})) {
    flattenChrome(node.children, node.name || key, out)
  }
  return out
}

export function parseNetscapeHtml(html: string): Array<{ title: string; url: string; folder: string }> {
  const out: Array<{ title: string; url: string; folder: string }> = []
  let folder = 'Imported'
  const folderRe = /<H3[^>]*>([^<]+)<\/H3>/gi
  const linkRe = /<A[^>]*HREF="([^"]+)"[^>]*>([^<]*)<\/A>/gi
  const tokens = html.split(/<\/?DT>/i)
  for (const token of tokens) {
    folderRe.lastIndex = 0
    const f = folderRe.exec(token)
    if (f) folder = f[1].trim() || folder
    linkRe.lastIndex = 0
    const a = linkRe.exec(token)
    if (a) out.push({ title: a[2].trim() || a[1], url: a[1], folder })
  }
  return out
}

async function sqliteJson(dbPath: string, sql: string): Promise<unknown[]> {
  const dir = await mkdtemp(join(tmpdir(), 'jackfruit-imp-'))
  const copy = join(dir, 'db')
  await copyFile(dbPath, copy)
  const { stdout } = await execFileAsync('sqlite3', ['-json', copy, sql], { timeout: 15_000 })
  if (!stdout.trim()) return []
  return JSON.parse(stdout) as unknown[]
}

function chromeTime(ts: number): number {
  // Chrome epoch microseconds since 1601
  if (!ts) return Date.now()
  return Math.round(ts / 1000 - 11_644_473_600_000)
}

export async function importFromBrowsers(opts: {
  bookmarks: BookmarkStore
  visits: VisitStore
  session?: Session
  filePath?: string
}): Promise<ImportResult> {
  const warnings: string[] = []
  let bookmarks = 0
  let visits = 0
  let cookies = 0
  const home = homedir()

  if (opts.filePath) {
    const raw = await readFile(opts.filePath, 'utf8')
    if (raw.trim().startsWith('{')) {
      bookmarks += await opts.bookmarks.importMany(await importChromeBookmarksFile(opts.filePath))
    } else {
      bookmarks += await opts.bookmarks.importMany(parseNetscapeHtml(raw))
    }
    return { bookmarks, visits, cookies, warnings }
  }

  for (const file of chromeBookmarkDir(home)) {
    try {
      const rows = await importChromeBookmarksFile(file)
      bookmarks += await opts.bookmarks.importMany(rows)
    } catch {
      /* missing */
    }
  }

  try {
    for (const file of chromeHistoryPaths(home)) {
      try {
        const rows = (await sqliteJson(
          file,
          'SELECT url, title, last_visit_time FROM urls ORDER BY last_visit_time DESC LIMIT 800'
        )) as Array<{ url: string; title: string; last_visit_time: number }>
        visits += await opts.visits.importMany(
          rows.map((r) => ({
            url: r.url,
            title: r.title,
            visitedAt: chromeTime(Number(r.last_visit_time))
          }))
        )
      } catch {
        /* locked or no sqlite3 */
      }
    }
  } catch {
    warnings.push('Could not read Chrome history (needs sqlite3 CLI and Chrome closed).')
  }

  if (opts.session) {
    try {
      const cookieFiles = chromeHistoryPaths(home).map((p) => p.replace(/History$/, 'Cookies'))
      for (const file of cookieFiles) {
        try {
          const rows = (await sqliteJson(
            file,
            'SELECT host_key, name, value, path, expires_utc, is_secure, is_httponly FROM cookies LIMIT 400'
          )) as Array<{
            host_key: string
            name: string
            value: string
            path: string
            expires_utc: number
            is_secure: number
            is_httponly: number
          }>
          for (const c of rows) {
            if (!c.value) continue
            const url = `${c.is_secure ? 'https' : 'http'}://${c.host_key.replace(/^\./, '')}${c.path || '/'}`
            try {
              await opts.session.cookies.set({
                url,
                name: c.name,
                value: c.value,
                path: c.path || '/',
                secure: Boolean(c.is_secure),
                httpOnly: Boolean(c.is_httponly),
                expirationDate: c.expires_utc ? chromeTime(Number(c.expires_utc)) / 1000 : undefined
              })
              cookies++
            } catch {
              /* skip encrypted/empty */
            }
          }
        } catch {
          /* skip */
        }
      }
      if (!cookies) {
        warnings.push('Cookie values were empty (Chrome encrypts them). Sign in to Gmail/Slack in Jackfruit instead.')
      }
    } catch {
      warnings.push('Cookie import is best-effort; most Chrome cookies stay encrypted.')
    }
  }

  warnings.push('Firefox: export Bookmarks HTML from Firefox and use Import file. Encrypted Chrome cookies cannot be copied - sign in here, or import Netscape cookies.txt.')
  return { bookmarks, visits, cookies, warnings }
}

export async function pickImportFile(): Promise<string | null> {
  const picked = await dialog.showOpenDialog({
    title: 'Import bookmarks HTML or Chrome Bookmarks JSON',
    properties: ['openFile'],
    filters: [
      { name: 'Bookmarks', extensions: ['html', 'json', 'htm'] },
      { name: 'All', extensions: ['*'] }
    ]
  })
  return picked.canceled ? null : picked.filePaths[0] || null
}

export async function pickTextFile(title: string, extensions: string[]): Promise<string | null> {
  const picked = await dialog.showOpenDialog({
    title,
    properties: ['openFile'],
    filters: [
      { name: 'Import', extensions },
      { name: 'All', extensions: ['*'] }
    ]
  })
  return picked.canceled ? null : picked.filePaths[0] || null
}

export async function importNetscapeCookies(session: Session, file: string): Promise<number> {
  const raw = await readFile(file, 'utf8')
  let n = 0
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const parts = t.split('\t')
    if (parts.length < 7) continue
    const [domain, , path, secure, expires, name, value] = parts
    if (!name || value == null) continue
    const host = domain.replace(/^\./, '')
    const url = `${secure.toUpperCase() === 'TRUE' ? 'https' : 'http'}://${host}${path || '/'}`
    try {
      await session.cookies.set({
        url,
        name,
        value,
        path: path || '/',
        secure: secure.toUpperCase() === 'TRUE',
        expirationDate: Number(expires) || undefined
      })
      n++
    } catch {
      /* skip */
    }
  }
  return n
}
