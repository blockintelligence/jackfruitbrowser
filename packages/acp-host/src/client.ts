import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter } from 'node:events'
import readline from 'node:readline'
import type {
  AcpContentBlock,
  AcpEvent,
  AcpMcpServerStdio,
  CompanionMode,
  PromptCapabilities,
  PromptResult
} from './types.js'

interface Pending {
  resolve: (value: unknown) => void
  reject: (err: Error) => void
}

export interface AcpHostOptions {
  binary: string
  cwd: string
  mcpServers?: AcpMcpServerStdio[]
  extraArgs?: string[]
  env?: NodeJS.ProcessEnv
}

export class AcpHost extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null
  private nextId = 1
  private pending = new Map<number, Pending>()
  private sessionId: string | null = null
  private bufferClosed = false
  private promptCapabilities: PromptCapabilities = {}

  constructor(private readonly options: AcpHostOptions) {
    super()
  }

  get connected(): boolean {
    return Boolean(this.child && !this.child.killed && this.sessionId)
  }

  getSessionId(): string | null {
    return this.sessionId
  }

  getPromptCapabilities(): PromptCapabilities {
    return { ...this.promptCapabilities }
  }

  supportsImages(): boolean {
    return this.promptCapabilities.image !== false
  }

  async start(): Promise<void> {
    if (this.child) return

    this.child = spawn(this.options.binary, ['acp', ...(this.options.extraArgs ?? [])], {
      cwd: this.options.cwd,
      env: { ...process.env, ...this.options.env },
      stdio: ['pipe', 'pipe', 'pipe']
    })

    this.child.on('error', (err) => this.emit('event', { type: 'error', message: err.message } satisfies AcpEvent))
    this.child.on('exit', (code) => {
      this.sessionId = null
      this.child = null
      for (const [, p] of this.pending) p.reject(new Error(`ACP agent exited (${code})`))
      this.pending.clear()
      this.emit('event', { type: 'status', message: `Cursor agent exited (${code ?? 'null'})` } satisfies AcpEvent)
    })

    this.child.stderr?.setEncoding('utf8')
    this.child.stderr?.on('data', (chunk: string) => {
      const line = chunk.trim()
      if (line) this.emit('event', { type: 'status', message: line } satisfies AcpEvent)
    })

    const rl = readline.createInterface({ input: this.child.stdout })
    rl.on('line', (line) => this.onLine(line))

    const init = (await this.send('initialize', {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false
      },
      clientInfo: { name: 'jackfruit-browser', title: 'Jackfruit Browser', version: '0.1.0' }
    })) as {
      agentCapabilities?: { promptCapabilities?: PromptCapabilities }
    }
    this.promptCapabilities = init?.agentCapabilities?.promptCapabilities || { image: true }

    await this.send('authenticate', { methodId: 'cursor_login' })

    const session = (await this.send('session/new', {
      cwd: this.options.cwd,
      mcpServers: this.options.mcpServers ?? []
    })) as { sessionId?: string }

    if (!session?.sessionId) throw new Error('ACP session/new did not return sessionId')
    this.sessionId = session.sessionId
    this.emit('event', { type: 'status', message: 'Connected to Cursor agent' } satisfies AcpEvent)
  }

  async setMode(mode: CompanionMode): Promise<void> {
    if (!this.sessionId) return
    try {
      await this.send('session/set_mode', { sessionId: this.sessionId, modeId: mode })
    } catch {
      // Older agents may not support set_mode; prompt text still includes the mode.
    }
  }

  async prompt(input: string | AcpContentBlock[]): Promise<PromptResult> {
    if (!this.sessionId) throw new Error('ACP session is not started')
    const blocks: AcpContentBlock[] = typeof input === 'string' ? [{ type: 'text', text: input }] : input
    const prompt = this.supportsImages()
      ? blocks
      : blocks.map((b) =>
          b.type === 'image'
            ? ({ type: 'text', text: `[Image attached: ${b.mimeType}${b.uri ? ` ${b.uri}` : ''}]` } as AcpContentBlock)
            : b
        )
    const result = (await this.send('session/prompt', {
      sessionId: this.sessionId,
      prompt
    })) as { stopReason?: string }
    this.emit('event', { type: 'done', stopReason: result?.stopReason } satisfies AcpEvent)
    return { stopReason: result?.stopReason }
  }

  async cancel(): Promise<void> {
    if (!this.sessionId) return
    this.notify('session/cancel', { sessionId: this.sessionId })
  }

  respondPermission(requestId: number, optionId: 'allow-once' | 'allow-always' | 'reject-once'): void {
    this.respond(requestId, { outcome: { outcome: 'selected', optionId } })
  }

  respondAskQuestion(requestId: number, answers: Array<{ questionId: string; selectedOptionIds: string[] }>): void {
    this.respond(requestId, { outcome: { outcome: 'answered', answers } })
  }

  respondPlan(requestId: number, accepted: boolean, reason?: string): void {
    this.respond(
      requestId,
      accepted ? { outcome: { outcome: 'accepted' } } : { outcome: { outcome: 'rejected', reason } }
    )
  }

  async stop(): Promise<void> {
    if (!this.child) return
    this.bufferClosed = true
    try {
      this.child.stdin.end()
    } catch {
      /* ignore */
    }
    this.child.kill()
    this.child = null
    this.sessionId = null
  }

  private onLine(line: string): void {
    if (!line.trim()) return
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(line) as Record<string, unknown>
    } catch {
      return
    }

    if (typeof msg.id === 'number' && (msg.result !== undefined || msg.error !== undefined)) {
      const waiter = this.pending.get(msg.id)
      if (!waiter) return
      this.pending.delete(msg.id)
      if (msg.error) {
        const err = msg.error as { message?: string }
        waiter.reject(new Error(err.message || JSON.stringify(msg.error)))
      } else {
        waiter.resolve(msg.result)
      }
      return
    }

    const method = String(msg.method || '')
    const id = typeof msg.id === 'number' ? msg.id : undefined
    const params = (msg.params ?? {}) as Record<string, unknown>

    if (method === 'session/update') {
      this.handleUpdate(params)
      return
    }
    if (method === 'session/request_permission' && id !== undefined) {
      this.emit('event', { type: 'permission', requestId: id, payload: params } satisfies AcpEvent)
      return
    }
    if (method === 'cursor/ask_question' && id !== undefined) {
      this.emit('event', {
        type: 'ask_question',
        requestId: id,
        payload: params as never
      } satisfies AcpEvent)
      return
    }
    if (method === 'cursor/create_plan' && id !== undefined) {
      this.emit('event', { type: 'create_plan', requestId: id, payload: params as never } satisfies AcpEvent)
      return
    }
    if (method === 'cursor/update_todos') {
      this.emit('event', { type: 'todos', todos: params } satisfies AcpEvent)
    }
  }

  private handleUpdate(params: Record<string, unknown>): void {
    const update = (params.update ?? params) as Record<string, unknown>
    const kind = String(update.sessionUpdate || update.type || '')
    if (kind === 'agent_message_chunk' || kind === 'agent_message') {
      const content = update.content as { text?: string } | undefined
      const text = content?.text || (typeof update.text === 'string' ? update.text : '')
      if (text) this.emit('event', { type: 'chunk', text } satisfies AcpEvent)
      return
    }
    if (kind === 'agent_thought_chunk') {
      const content = update.content as { text?: string } | undefined
      if (content?.text) this.emit('event', { type: 'thought', text: content.text } satisfies AcpEvent)
      return
    }
    if (kind.includes('tool')) {
      this.emit('event', {
        type: 'tool',
        name: String(update.title || update.kind || update.toolCallId || 'tool'),
        status: String(update.status || ''),
        detail: typeof update.content === 'string' ? update.content : undefined
      } satisfies AcpEvent)
    }
  }

  private send(method: string, params: unknown): Promise<unknown> {
    const id = this.nextId++
    this.write({ jsonrpc: '2.0', id, method, params })
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id)
          reject(new Error(`ACP timeout: ${method}`))
        }
      }, 10 * 60 * 1000)
    })
  }

  private notify(method: string, params: unknown): void {
    this.write({ jsonrpc: '2.0', method, params })
  }

  private respond(id: number, result: unknown): void {
    this.write({ jsonrpc: '2.0', id, result })
  }

  private write(obj: unknown): void {
    if (!this.child || this.bufferClosed) throw new Error('ACP process is not running')
    this.child.stdin.write(`${JSON.stringify(obj)}\n`)
  }
}
