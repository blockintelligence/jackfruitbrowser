export type CompanionMode = 'ask' | 'plan' | 'agent'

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
