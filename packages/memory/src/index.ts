import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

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
    return this.store.conversations
  }

  async upsert(convo: Conversation): Promise<void> {
    await this.load()
    const idx = this.store.conversations.findIndex((c) => c.id === convo.id)
    if (idx >= 0) this.store.conversations[idx] = convo
    else this.store.conversations.unshift(convo)
    this.store.conversations = this.store.conversations.slice(0, 50)
    await this.save()
  }
}
