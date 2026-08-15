import type { ReactNode } from 'react'
import type { SkillItem } from './Composer'
import type { AgentTodo, TaskStep } from './TaskProgress'

export type { TaskStep, AgentTodo } from './TaskProgress'
export type CompanionMode = 'ask' | 'plan' | 'agent'
export type JackMood = 'idle' | 'listen' | 'think' | 'speak' | 'ask' | 'sleep'
export type AutomationMode = 'permissioned' | 'complete'

export interface AgentTaskView {
  id: string
  title: string
  host: string
  mode: AutomationMode
  status: 'running' | 'paused' | 'done' | 'error'
  done: number
  total: number
  currentStep: string
  artifactPath?: string
  nextGated?: string
}

export interface MessageAttachment {
  id: string
  name?: string
  mimeType: string
  previewUrl?: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  streaming?: boolean
  status?: 'queued' | 'sending' | 'sent'
  attachments?: MessageAttachment[]
}

export interface QueueItem {
  id: string
  messageId: string
  text: string
  attachmentCount: number
  position: number
}

export interface SendPayload {
  text: string
  attachments?: Array<{
    mimeType: string
    name?: string
    dataUrl: string
  }>
  automationMode?: AutomationMode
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
  model: string
  busy: boolean
  statusChip?: string
  mood: JackMood
  mascot: ReactNode
  connection: ConnectionState
  approvals: ApprovalCard[]
  askQuestions?: {
    requestId: number
    title?: string
    questions: Array<{
      id: string
      prompt: string
      options: Array<{ id: string; label: string }>
      allowMultiple?: boolean
    }>
  } | null
  plan?: { requestId: number; name?: string; overview?: string; plan: string } | null
  settings: {
    kind: 'cursor-acp' | 'openai-compatible'
    openaiBaseUrl: string
    openaiApiKey: string
    openaiModel: string
    acpBinary: string
    acpModel?: string
  }
  skills: SkillItem[]
  history: HistoryItem[]
  queue?: QueueItem[]
  taskSteps?: TaskStep[]
  todos?: AgentTodo[]
  taskTitle?: string
  conversationId?: string
  pageUrl: string
  pageTitle: string
  workspaceFiles?: Array<{ path: string; name: string }>
  companions?: Array<{ id: string; name: string }>
  activeCompanionId?: string
  meetingActive?: boolean
  extraMcpServers?: Array<{ name: string; command: string; args: string[] }>
  automationMode?: AutomationMode
  agentTask?: AgentTaskView
  onSend: (payload: SendPayload) => void
  onCancel: () => void
  onMode: (mode: CompanionMode) => void
  onModel: (model: string) => void
  onRunSkill: (skill: SkillItem) => void
  onSaveSkill: (skill: SkillItem) => void
  onDeleteSkill: (id: string) => void
  onApprove: (id: string, allow: boolean) => void
  onAnswerQuestion: (requestId: number, answers: Array<{ questionId: string; selectedOptionIds: string[] }>) => void
  onPlan: (requestId: number, accepted: boolean) => void
  onConnect: () => void
  onSaveSettings: (settings: CompanionProps['settings']) => void
  onCopyMcp: () => void
  onNewChat: () => void
  onOpenChat: (id: string) => void
  onDeleteChat: (id: string) => void
  onOpenUrl?: (url: string) => void
  onQueueClear?: () => void
  onQueueRemove?: (id: string) => void
  onQueueMove?: (id: string, direction: 'up' | 'down') => void
  onSwitchCompanion?: (id: string) => void
  onCreateCompanion?: (name: string) => void
  onOpenWorkspaceFile?: (path: string) => void
  onSaveMcpServers?: (servers: Array<{ name: string; command: string; args: string[] }>) => void
  onStartMeeting?: () => void
  onStopMeeting?: (payload: { transcript: string; startedAt: number; title?: string; audioBase64?: string }) => void
  onAutomationMode?: (mode: AutomationMode) => void
}
