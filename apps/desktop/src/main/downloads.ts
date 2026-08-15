import type { DownloadItem, Session } from 'electron'
import { join } from 'node:path'
import { app, shell } from 'electron'
import { readJsonFile, writeJsonFile } from './json-file.js'

export interface DownloadRecord {
  id: string
  filename: string
  url: string
  state: string
  received: number
  total: number
  path?: string
  startedAt?: number
}

const items = new Map<string, DownloadItem>()
const MAX = 100

export class DownloadLog {
  private file: string
  rows: DownloadRecord[] = []
  private loaded = false

  constructor(userData: string) {
    this.file = join(userData, 'downloads.json')
  }

  static inUserData(): DownloadLog {
    return new DownloadLog(app.getPath('userData'))
  }

  async load(): Promise<void> {
    if (this.loaded) return
    const raw = await readJsonFile<{ rows: DownloadRecord[] }>(this.file, { rows: [] })
    this.rows = Array.isArray(raw.rows) ? raw.rows : []
    this.loaded = true
  }

  async persist(): Promise<void> {
    await writeJsonFile(this.file, { rows: this.rows.slice(0, MAX) })
  }

  async upsert(rec: DownloadRecord): Promise<DownloadRecord[]> {
    await this.load()
    this.rows = [rec, ...this.rows.filter((r) => r.id !== rec.id)].slice(0, MAX)
    await this.persist()
    return this.rows
  }

  async list(): Promise<DownloadRecord[]> {
    await this.load()
    return [...this.rows]
  }

  async clear(): Promise<void> {
    await this.load()
    this.rows = []
    await this.persist()
  }
}

function idOf(item: DownloadItem): string {
  return `${item.getURL()}::${item.getFilename()}`
}

export function attachDownloads(sess: Session, onEvent: (payload: DownloadRecord) => void): void {
  sess.on('will-download', (_event, item) => {
    const id = idOf(item)
    items.set(id, item)
    const emit = (state: string): void => {
      onEvent({
        id,
        filename: item.getFilename(),
        url: item.getURL(),
        state,
        received: item.getReceivedBytes(),
        total: item.getTotalBytes(),
        path: item.getSavePath() || undefined,
        startedAt: Date.now()
      })
    }
    emit('progressing')
    item.on('updated', (_e, state) => emit(state))
    item.once('done', (_e, state) => {
      emit(state)
      items.delete(id)
    })
  })
}

export function showDownload(path: string): void {
  shell.showItemInFolder(path)
}

export function openExternal(url: string): void {
  if (/^https?:/i.test(url)) void shell.openExternal(url)
}

export function pauseDownload(id: string): boolean {
  const item = items.get(id)
  if (!item || item.isPaused()) return false
  item.pause()
  return true
}

export function resumeDownload(id: string): boolean {
  const item = items.get(id)
  if (!item || !item.isPaused()) return false
  item.resume()
  return true
}

export function cancelDownload(id: string): boolean {
  const item = items.get(id)
  if (!item) return false
  item.cancel()
  return true
}

export function retryDownload(id: string): string | null {
  const item = items.get(id)
  if (item) return item.getURL()
  return null
}
