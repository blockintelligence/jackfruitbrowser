import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app } from 'electron'
import { readJsonFile, writeJsonFile } from './json-file.js'

export interface Bookmark {
  id: string
  title: string
  url: string
  folder: string
  createdAt: number
}

interface Store {
  bookmarks: Bookmark[]
}

export class BookmarkStore {
  private file: string
  private store: Store = { bookmarks: [] }
  private loaded = false

  constructor(userData: string) {
    this.file = join(userData, 'bookmarks.json')
  }

  static inUserData(): BookmarkStore {
    return new BookmarkStore(app.getPath('userData'))
  }

  async load(): Promise<void> {
    if (this.loaded) return
    this.store = await readJsonFile<Store>(this.file, { bookmarks: [] })
    if (!Array.isArray(this.store.bookmarks)) this.store.bookmarks = []
    this.loaded = true
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, this.store)
  }

  async list(): Promise<Bookmark[]> {
    await this.load()
    return [...this.store.bookmarks]
  }

  async folders(): Promise<string[]> {
    await this.load()
    const set = new Set(this.store.bookmarks.map((b) => b.folder || 'Bookmarks').filter(Boolean))
    return ['Bookmarks', ...[...set].filter((f) => f !== 'Bookmarks').sort()]
  }

  async findByUrl(url: string): Promise<Bookmark | null> {
    await this.load()
    return this.store.bookmarks.find((b) => b.url === url) ?? null
  }

  async add(input: { title: string; url: string; folder?: string }): Promise<Bookmark> {
    await this.load()
    const existing = this.store.bookmarks.find((b) => b.url === input.url)
    if (existing) {
      existing.title = input.title || existing.title
      if (input.folder) existing.folder = input.folder
      await this.persist()
      return existing
    }
    const row: Bookmark = {
      id: randomUUID(),
      title: input.title || input.url,
      url: input.url,
      folder: input.folder?.trim() || 'Bookmarks',
      createdAt: Date.now()
    }
    this.store.bookmarks.unshift(row)
    await this.persist()
    return row
  }

  async remove(id: string): Promise<void> {
    await this.load()
    this.store.bookmarks = this.store.bookmarks.filter((b) => b.id !== id)
    await this.persist()
  }

  async move(id: string, folder: string): Promise<Bookmark | null> {
    await this.load()
    const row = this.store.bookmarks.find((b) => b.id === id)
    if (!row) return null
    row.folder = folder.trim() || 'Bookmarks'
    await this.persist()
    return row
  }

  async renameFolder(from: string, to: string): Promise<void> {
    await this.load()
    const next = to.trim() || 'Bookmarks'
    for (const b of this.store.bookmarks) {
      if (b.folder === from) b.folder = next
    }
    await this.persist()
  }

  async importMany(rows: Array<{ title: string; url: string; folder?: string }>): Promise<number> {
    await this.load()
    let n = 0
    const seen = new Set(this.store.bookmarks.map((b) => b.url))
    for (const row of rows) {
      if (!row.url || seen.has(row.url)) continue
      seen.add(row.url)
      this.store.bookmarks.push({
        id: randomUUID(),
        title: row.title || row.url,
        url: row.url,
        folder: row.folder?.trim() || 'Imported',
        createdAt: Date.now()
      })
      n++
    }
    await this.persist()
    return n
  }

  async suggest(query: string, limit = 8): Promise<Bookmark[]> {
    await this.load()
    const q = query.trim().toLowerCase()
    if (!q) return this.store.bookmarks.slice(0, limit)
    return this.store.bookmarks
      .filter((b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q) || b.folder.toLowerCase().includes(q))
      .slice(0, limit)
  }
}
