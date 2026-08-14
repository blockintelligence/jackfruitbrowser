import type { ReactNode } from 'react'

export type CompanionMode = 'ask' | 'plan' | 'agent'
export type JackMood = 'idle' | 'listen' | 'think' | 'speak' | 'ask' | 'sleep'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  streaming?: boolean
}

export interface ApprovalCard {
  id: string
  tool: string
  summary: string
  destructive: boolean
}

export interface ConnectionState {
  kind: 'cursor-acp' | 'openai-compatible'
  installed: boolean
  loggedIn: boolean
  connected: boolean
  binary: string | null
  message: string
  mcpPort?: number
  mcpConfig?: string
  installUnix: string
  installWindows: string
}

export interface HistoryItem {
  id: string
  title: string
  updatedAt: number
  preview?: string
}

export interface CompanionProps {
  messages: ChatMessage[]
  mode: CompanionMode
  busy: boolean
  statusChip?: string
  mood: JackMood
  mascot: ReactNode
  connection: ConnectionState
  approvals: ApprovalCard[]
  askQuestions?: {
    requestId: number
    title?: string
    questions: Array<{ id: string; prompt: string; options: Array<{ id: string; label: string }> }>
  } | null
  plan?: { requestId: number; name?: string; overview?: string; plan: string } | null
  settings: {
    kind: 'cursor-acp' | 'openai-compatible'
    openaiBaseUrl: string
    openaiApiKey: string
    openaiModel: string
    acpBinary: string
  }
  history: HistoryItem[]
  conversationId?: string
  pageUrl: string
  pageTitle: string
  onSend: (text: string) => void
  onCancel: () => void
  onMode: (mode: CompanionMode) => void
  onSkill: (skill: 'summarize' | 'extract' | 'translate' | 'explain') => void
  onApprove: (id: string, allow: boolean) => void
  onAnswerQuestion: (requestId: number, answers: Array<{ questionId: string; selectedOptionIds: string[] }>) => void
  onPlan: (requestId: number, accepted: boolean) => void
  onConnect: () => void
  onSaveSettings: (settings: CompanionProps['settings']) => void
  onCopyMcp: () => void
  onNewChat: () => void
  onOpenChat: (id: string) => void
  onDeleteChat: (id: string) => void
}
