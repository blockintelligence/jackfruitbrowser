export type CompanionMode = 'ask' | 'plan' | 'agent'

/** ACP content blocks for session/prompt (aligned with Agent Client Protocol). */
export type AcpContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mimeType: string; data: string; uri?: string }

export interface AcpMcpServerStdio {
  name: string
  command: string
  args: string[]
  env: Array<{ name: string; value: string }>
}

export interface AcpPermissionRequest {
  id: number
  toolCall?: unknown
  options?: unknown
}

export interface AcpAskQuestion {
  toolCallId: string
  title?: string
  questions: Array<{
    id: string
    prompt: string
    options: Array<{ id: string; label: string }>
    allowMultiple?: boolean
  }>
}

export interface AcpPlan {
  toolCallId: string
  name?: string
  overview?: string
  plan: string
}

export type AcpEvent =
  | { type: 'chunk'; text: string }
  | { type: 'thought'; text: string }
  | { type: 'tool'; name?: string; status?: string; detail?: string }
  | { type: 'permission'; requestId: number; payload: unknown }
  | { type: 'ask_question'; requestId: number; payload: AcpAskQuestion }
  | { type: 'create_plan'; requestId: number; payload: AcpPlan }
  | { type: 'todos'; todos: unknown }
  | { type: 'status'; message: string }
  | { type: 'error'; message: string }
  | { type: 'done'; stopReason?: string }

export interface PromptResult {
  stopReason?: string
}

export interface PromptCapabilities {
  image?: boolean
  audio?: boolean
  embeddedContext?: boolean
}
