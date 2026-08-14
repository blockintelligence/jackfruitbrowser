import { AcpHost, type AcpContentBlock, type AcpEvent, type CompanionMode } from '@jackfruit/acp-host'
import type { BrainFactoryContext, BrainListener, BrainPrompt, BrainProvider, BrainSettings } from './types.js'

export class CursorAcpProvider implements BrainProvider {
  readonly id = 'cursor-acp'
  private host: AcpHost | null = null
  private listeners = new Set<BrainListener>()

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
    if (this.host) return
    const binary = this.settings.acpBinary
    if (!binary) throw new Error('Cursor CLI was not found. Install it, then run agent login.')
    const model = this.settings.acpModel && this.settings.acpModel !== 'auto' ? this.settings.acpModel : null
    const extraArgs = [
      ...(this.settings.acpArgs ?? []),
      ...(model ? ['--model', model] : [])
    ]
    this.host = new AcpHost({
      binary,
      cwd: this.ctx.cwd,
      extraArgs,
      mcpServers: this.ctx.mcpStdio
        ? [
            {
              name: 'jackfruit-browser',
              command: this.ctx.mcpStdio.command,
              args: this.ctx.mcpStdio.args,
              env: this.ctx.mcpStdio.env
            }
          ]
        : []
    })
    this.host.on('event', (e: AcpEvent) => this.emit(e))
    await this.host.start()
  }

  async disconnect(): Promise<void> {
    await this.host?.stop()
    this.host = null
  }

  async setMode(mode: CompanionMode): Promise<void> {
    await this.host?.setMode(mode)
  }

  async prompt(input: BrainPrompt): Promise<void> {
    if (!this.host) await this.connect()
    await this.host!.setMode(input.mode)
    const system = [
      `You are the Jackfruit Browser companion. You see the user's live desktop browser tab.`,
      `Mode: ${input.mode}.`,
      input.mode === 'ask'
        ? 'Answer using the page context. Do not call browser tools unless necessary.'
        : input.mode === 'plan'
          ? 'Make a plan. Prefer read-only tools (snapshot, extract). When the user must choose, use ask_question with selectable options — never dump multiple-choice questions as plain chat text.'
          : 'You may use Jackfruit MCP browser_* tools to act on the live tab. Confirm destructive actions. When you need a decision, use ask_question with clear selectable options instead of writing the question into the chat transcript.',
      '',
      'Page context:',
      input.pageContext
    ].join('\n')

    const blocks: AcpContentBlock[] = [{ type: 'text', text: system }]
    const attachments = input.attachments || []
    for (const att of attachments) {
      if (!att.mimeType.startsWith('image/') || !att.data) continue
      blocks.push({
        type: 'image',
        mimeType: att.mimeType,
        data: att.data,
        uri: att.name ? `attachment://${encodeURIComponent(att.name)}` : undefined
      })
    }
    const userText = input.text.trim() || (attachments.length ? '(see attached image)' : '')
    blocks.push({ type: 'text', text: `User:\n${userText}` })
    await this.host!.prompt(blocks)
  }

  async cancel(): Promise<void> {
    await this.host?.cancel()
  }

  respondPermission(requestId: number, optionId: 'allow-once' | 'allow-always' | 'reject-once'): void {
    this.host?.respondPermission(requestId, optionId)
  }

  respondAskQuestion(requestId: number, answers: Array<{ questionId: string; selectedOptionIds: string[] }>): void {
    this.host?.respondAskQuestion(requestId, answers)
  }

  respondPlan(requestId: number, accepted: boolean, reason?: string): void {
    this.host?.respondPlan(requestId, accepted, reason)
  }
}
