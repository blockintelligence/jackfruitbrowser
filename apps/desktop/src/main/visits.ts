import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app } from 'electron'
import { readJsonFile, writeJsonFile } from './json-file.js'

export interface Visit {
  id: string
  url: string
  title: string
  visitedAt: number
}

interface Store {
  visits: Visit[]
}

const MAX = 5000

export function shouldRecordVisit(url: string): boolean {
  if (!url) return false
  if (url.startsWith('file:') || url.startsWith('data:') || url.startsWith('about:')) return false
  if (url.includes('newtab.html') || url.includes('settings.html') || url.includes('table.html') || url.includes('hud.html') || url.includes('deck.html')) {
    return false
  }
  return /^https?:/i.test(url)
}

export class VisitStore {
  private file: string
  private store: Store = { visits: [] }
  private loaded = false

  constructor(userData: string) {
    this.file = join(userData, 'visits.json')
  }

  static inUserData(): VisitStore {
    return new VisitStore(app.getPath('userData'))
  }

  async load(): Promise<void> {
    if (this.loaded) return
    this.store = await readJsonFile<Store>(this.file, { visits: [] })
    if (!Array.isArray(this.store.visits)) this.store.visits = []
    this.loaded = true
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, this.store)
  }

  async list(limit = 400): Promise<Visit[]> {
    await this.load()
    return this.store.visits.slice(0, limit)
  }

  async record(url: string, title: string): Promise<void> {
    if (!shouldRecordVisit(url)) return
    await this.load()
    const now = Date.now()
    const last = this.store.visits[0]
    if (last && last.url === url && now - last.visitedAt < 8_000) {
      last.title = title || last.title
      last.visitedAt = now
    } else {
      this.store.visits.unshift({
        id: randomUUID(),
        url,
        title: title || url,
        visitedAt: now
      })
    }
    this.store.visits = this.store.visits.slice(0, MAX)
    await this.persist()
  }

  async importMany(rows: Array<{ url: string; title: string; visitedAt?: number }>): Promise<number> {
    await this.load()
    let n = 0
    for (const row of rows) {
      if (!shouldRecordVisit(row.url)) continue
      this.store.visits.push({
        id: randomUUID(),
        url: row.url,
        title: row.title || row.url,
        visitedAt: row.visitedAt || Date.now()
      })
      n++
    }
    this.store.visits.sort((a, b) => b.visitedAt - a.visitedAt)
    this.store.visits = this.store.visits.slice(0, MAX)
    await this.persist()
    return n
  }

  async clear(): Promise<void> {
    await this.load()
    this.store.visits = []
    await this.persist()
  }

  async remove(id: string): Promise<void> {
    await this.load()
    this.store.visits = this.store.visits.filter((v) => v.id !== id)
    await this.persist()
  }

  async clearSince(since: number): Promise<void> {
    await this.load()
    this.store.visits = this.store.visits.filter((v) => v.visitedAt < since)
    await this.persist()
  }

  async query(opts: { q?: string; limit?: number } = {}): Promise<Visit[]> {
    await this.load()
    const q = (opts.q || '').trim().toLowerCase()
    const limit = opts.limit || 400
    const rows = q
      ? this.store.visits.filter((v) => v.title.toLowerCase().includes(q) || v.url.toLowerCase().includes(q))
      : this.store.visits
    return rows.slice(0, limit)
  }

  async suggest(query: string, limit = 8): Promise<Visit[]> {
    await this.load()
    const q = query.trim().toLowerCase()
    const seen = new Set<string>()
    const out: Visit[] = []
    for (const v of this.store.visits) {
      if (seen.has(v.url)) continue
      if (q && !v.title.toLowerCase().includes(q) && !v.url.toLowerCase().includes(q)) continue
      seen.add(v.url)
      out.push(v)
      if (out.length >= limit) break
    }
    return out
  }
}
