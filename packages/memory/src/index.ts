import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  createdAt: number
}

export interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  updatedAt: number
  createdAt: number
}

interface Store {
  conversations: Conversation[]
}

export class MemoryStore {
  private store: Store = { conversations: [] }
  private loaded = false

  constructor(private readonly filePath: string) {}

  static inUserData(userData: string): MemoryStore {
    return new MemoryStore(join(userData, 'jackfruit-memory.json'))
  }

  async load(): Promise<void> {
    if (this.loaded) return
    try {
      const raw = await readFile(this.filePath, 'utf8')
      this.store = JSON.parse(raw) as Store
      if (!Array.isArray(this.store.conversations)) this.store.conversations = []
      for (const c of this.store.conversations) {
        if (!c.createdAt) c.createdAt = c.updatedAt || Date.now()
      }
    } catch {
      this.store = { conversations: [] }
    }
    this.loaded = true
  }

  async save(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true })
    await writeFile(this.filePath, JSON.stringify(this.store, null, 2), 'utf8')
  }

  async list(): Promise<Conversation[]> {
    await this.load()
    return [...this.store.conversations].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async get(id: string): Promise<Conversation | null> {
    await this.load()
    return this.store.conversations.find((c) => c.id === id) ?? null
  }

  async create(title = 'New chat'): Promise<Conversation> {
    await this.load()
    const now = Date.now()
    const convo: Conversation = {
      id: randomUUID(),
      title,
      messages: [],
      createdAt: now,
      updatedAt: now
    }
    this.store.conversations.unshift(convo)
    this.store.conversations = this.store.conversations.slice(0, 50)
    await this.save()
    return convo
  }

  async upsert(convo: Conversation): Promise<void> {
    await this.load()
    const idx = this.store.conversations.findIndex((c) => c.id === convo.id)
    const next = {
      ...convo,
      createdAt: convo.createdAt || Date.now(),
      updatedAt: Date.now()
    }
    if (idx >= 0) this.store.conversations[idx] = next
    else this.store.conversations.unshift(next)
    this.store.conversations = this.store.conversations.slice(0, 50)
    await this.save()
  }

  async remove(id: string): Promise<void> {
    await this.load()
    this.store.conversations = this.store.conversations.filter((c) => c.id !== id)
    await this.save()
  }

  async clear(): Promise<void> {
    await this.load()
    this.store.conversations = []
    await this.save()
  }
}
