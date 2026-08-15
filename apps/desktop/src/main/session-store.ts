import { join } from 'node:path'
import { app } from 'electron'
import { readJsonFile, writeJsonFile } from './json-file.js'

export interface SessionTab {
  url: string
  title: string
  pinned?: boolean
  active?: boolean
}

export interface ClosedTab {
  url: string
  title: string
}

export interface SavedSession {
  tabs: SessionTab[]
  closed: ClosedTab[]
}

function filePath(): string {
  return join(app.getPath('userData'), 'session.json')
}

export function shouldPersistUrl(url: string, onlyTab: boolean): boolean {
  if (!url) return false
  if (url.includes('hud.html')) return false
  const internal = url.includes('newtab.html') || url.includes('settings.html')
  if (internal) return onlyTab
  return true
}

export async function loadSession(): Promise<SavedSession> {
  const raw = await readJsonFile<SavedSession>(filePath(), { tabs: [], closed: [] })
  return {
    tabs: Array.isArray(raw.tabs) ? raw.tabs.filter((t) => t && t.url) : [],
    closed: Array.isArray(raw.closed) ? raw.closed.filter((t) => t && t.url).slice(0, 20) : []
  }
}

let writeTimer: ReturnType<typeof setTimeout> | null = null

export function saveSessionDebounced(session: SavedSession): void {
  if (writeTimer) clearTimeout(writeTimer)
  writeTimer = setTimeout(() => {
    writeTimer = null
    void writeJsonFile(filePath(), session)
  }, 350)
}

export async function saveSessionNow(session: SavedSession): Promise<void> {
  if (writeTimer) {
    clearTimeout(writeTimer)
    writeTimer = null
  }
  await writeJsonFile(filePath(), session)
}
