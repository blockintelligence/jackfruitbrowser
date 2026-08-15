import type { AcpEvent, CompanionMode } from '@jackfruit/acp-host'
import type { BrowserBackend } from '@jackfruit/mcp-server'

export type AutomationMode = 'permissioned' | 'complete'

export interface BrainSettings {
  kind: 'cursor-acp' | 'openai-compatible'
  acpBinary?: string
  acpArgs?: string[]
  /** Cursor CLI model id, or "auto" */
  acpModel?: string
  openaiBaseUrl?: string
  openaiApiKey?: string
  openaiModel?: string
}

/** Image (or other binary) attachment for ACP session/prompt content blocks. */
export interface BrainAttachment {
  mimeType: string
  /** Raw base64 payload (no data: URL prefix). */
  data: string
  name?: string
}

export interface BrainPrompt {
  text: string
  mode: CompanionMode
  pageContext: string
  attachments?: BrainAttachment[]
  automationMode?: AutomationMode
}

export type BrainListener = (event: AcpEvent) => void

export interface BrainProvider {
  readonly id: string
  connect(): Promise<void>
  disconnect(): Promise<void>
  prompt(input: BrainPrompt): Promise<void>
  cancel(): Promise<void>
  setMode(mode: CompanionMode): Promise<void>
  onEvent(listener: BrainListener): () => void
  respondPermission?(requestId: number, optionId: 'allow-once' | 'allow-always' | 'reject-once'): void
  respondAskQuestion?(requestId: number, answers: Array<{ questionId: string; selectedOptionIds: string[] }>): void
  respondPlan?(requestId: number, accepted: boolean, reason?: string): void
}

export interface BrainFactoryContext {
  cwd: string
  backend: BrowserBackend
  mcpStdio?: {
    command: string
    args: string[]
    env: Array<{ name: string; value: string }>
  }
  extraMcpServers?: Array<{
    name: string
    command: string
    args: string[]
    env?: Array<{ name: string; value: string }>
  }>
  memoryIndex?: string
}
