import type { AcpEvent } from '@jackfruit/acp-host'
import { runFallbackAgent } from './fallback-agent.js'
import type { BrainFactoryContext, BrainListener, BrainPrompt, BrainProvider, BrainSettings } from './types.js'

export class OpenAiCompatibleProvider implements BrainProvider {
  readonly id = 'openai-compatible'
  private listeners = new Set<BrainListener>()
  private abort: AbortController | null = null

  constructor(
    private readonly settings: BrainSettings,
    private readonly ctx: BrainFactoryContext
  ) {}

  onEvent(listener: BrainListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(event: AcpEvent): void {
    for (const l of this.listeners) l(event)
  }

  async connect(): Promise<void> {
    this.emit({ type: 'status', message: 'Using OpenAI-compatible fallback (Ollama / API key)' })
  }

  async disconnect(): Promise<void> {
    this.abort?.abort()
    this.abort = null
  }

  async setMode(): Promise<void> {
    /* no-op */
  }

  async prompt(input: BrainPrompt): Promise<void> {
    this.abort?.abort()
    this.abort = new AbortController()
    const baseUrl = this.settings.openaiBaseUrl || 'http://127.0.0.1:11434/v1'
    const model = this.settings.openaiModel || 'llama3.2'
    try {
      await runFallbackAgent({
        backend: this.ctx.backend,
        baseUrl,
        apiKey: this.settings.openaiApiKey || 'ollama',
        model,
        mode: input.mode,
        userText:
          input.text +
          (input.attachments?.length
            ? `\n\n[${input.attachments.length} image attachment(s) - use Cursor ACP for vision]`
            : ''),
        pageContext:
          (this.ctx.memoryIndex ? `Memory:\n${this.ctx.memoryIndex}\n\n` : '') + input.pageContext,
        automationMode: input.automationMode,
        emit: (e) => this.emit(e),
        signal: this.abort.signal
      })
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      this.emit({ type: 'error', message: err instanceof Error ? err.message : String(err) })
      this.emit({ type: 'done', stopReason: 'error' })
    }
  }

  async cancel(): Promise<void> {
    this.abort?.abort()
  }
}
