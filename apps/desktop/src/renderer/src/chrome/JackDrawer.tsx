import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Companion,
  type ApprovalCard,
  type ChatMessage,
  type CompanionMode,
  type ConnectionState,
  type HistoryItem,
  type JackMood
} from '@jackfruit/companion-ui'

interface CompanionState {
  messages: ChatMessage[]
  mode: CompanionMode
  busy: boolean
  statusChip?: string
  conversationId?: string
  history?: HistoryItem[]
  page: { url: string; title: string } | null
  settings: {
    kind: 'cursor-acp' | 'openai-compatible'
    openaiBaseUrl?: string
    openaiApiKey?: string
    openaiModel?: string
    acpBinary?: string
  }
  connection: ConnectionState
}

export function JackDrawer({
  open,
  mascot,
  mood,
  onAskingChange
}: {
  open: boolean
  mascot: ReactNode
  mood: JackMood
  onAskingChange?: (asking: boolean) => void
}) {
  const [state, setState] = useState<CompanionState | null>(null)
  const [approvals, setApprovals] = useState<ApprovalCard[]>([])
  const [askQuestions, setAskQuestions] = useState<{
    requestId: number
    title?: string
    questions: Array<{ id: string; prompt: string; options: Array<{ id: string; label: string }> }>
  } | null>(null)
  const [plan, setPlan] = useState<{ requestId: number; name?: string; overview?: string; plan: string } | null>(null)

  useEffect(() => {
    const offState = window.jackfruit.on('companion:state', (payload) => setState(payload as CompanionState))
    const offAppr = window.jackfruit.on('approvals:request', (payload) => {
      setApprovals((prev) => [...prev, payload as ApprovalCard])
    })
    const offQ = window.jackfruit.on('acp:ask_question', (payload) => {
      const p = payload as { requestId: number; payload: { title?: string; questions: never[] } }
      setAskQuestions({ requestId: p.requestId, title: p.payload?.title, questions: p.payload?.questions || [] })
    })
    const offPlan = window.jackfruit.on('acp:create_plan', (payload) => {
      const p = payload as { requestId: number; payload: { name?: string; overview?: string; plan: string } }
      setPlan({ requestId: p.requestId, ...p.payload })
    })
    const offPerm = window.jackfruit.on('acp:permission', (payload) => {
      const p = payload as { requestId: number }
      setApprovals((prev) => [
        ...prev,
        {
          id: `acp:${p.requestId}`,
          tool: 'cursor-agent',
          summary: 'Jack wants to take an action on this page. Allow this step?',
          destructive: false
        }
      ])
    })
    void window.jackfruit.companion.refresh()
    return () => {
      offState()
      offAppr()
      offQ()
      offPlan()
      offPerm()
    }
  }, [])

  useEffect(() => {
    onAskingChange?.(approvals.length > 0)
  }, [approvals, onAskingChange])

  const settings = useMemo(
    () => ({
      kind: state?.settings.kind || 'cursor-acp',
      openaiBaseUrl: state?.settings.openaiBaseUrl || 'http://127.0.0.1:11434/v1',
      openaiApiKey: state?.settings.openaiApiKey || '',
      openaiModel: state?.settings.openaiModel || 'llama3.2',
      acpBinary: state?.settings.acpBinary || ''
    }),
    [state]
  )

  const connection: ConnectionState = state?.connection ?? {
    kind: 'cursor-acp',
    installed: false,
    loggedIn: false,
    connected: false,
    binary: null,
    message: 'Needs Cursor CLI',
    installUnix: 'curl https://cursor.com/install -fsS | bash',
    installWindows: "irm 'https://cursor.com/install?win32=true' | iex"
  }

  if (!open) return null

  return (
    <aside className="h-full w-[360px] shrink-0 border-l border-[var(--line)] bg-[var(--bark)]">
      <Companion
        messages={state?.messages ?? []}
        mode={state?.mode ?? 'ask'}
        busy={Boolean(state?.busy)}
        statusChip={state?.statusChip}
        mood={mood}
        mascot={mascot}
        connection={connection}
        approvals={approvals}
        askQuestions={askQuestions}
        plan={plan}
        settings={settings}
        history={state?.history ?? []}
        conversationId={state?.conversationId}
        pageUrl={state?.page?.url ?? ''}
        pageTitle={state?.page?.title ?? ''}
        onSend={(text) => void window.jackfruit.companion.send(text)}
        onCancel={() => void window.jackfruit.companion.cancel()}
        onMode={(m) => void window.jackfruit.companion.setMode(m)}
        onSkill={(s) => void window.jackfruit.companion.skill(s)}
        onApprove={(id, allow) => {
          if (id.startsWith('acp:')) {
            const requestId = Number(id.slice(4))
            void window.jackfruit.acp.permission(requestId, allow ? 'allow-once' : 'reject-once')
          } else {
            void window.jackfruit.approvals.resolve(id, allow)
          }
          setApprovals((prev) => prev.filter((a) => a.id !== id))
        }}
        onAnswerQuestion={(requestId, answers) => {
          void window.jackfruit.acp.answerQuestion(requestId, answers)
          setAskQuestions(null)
        }}
        onPlan={(requestId, accepted) => {
          void window.jackfruit.acp.plan(requestId, accepted)
          setPlan(null)
        }}
        onConnect={() => void window.jackfruit.companion.connect()}
        onSaveSettings={(next) => void window.jackfruit.settings.set(next)}
        onCopyMcp={() => {
          void window.jackfruit.mcp.config().then((cfg) => {
            if (typeof cfg === 'string') void navigator.clipboard.writeText(cfg)
          })
        }}
        onNewChat={() => void window.jackfruit.companion.newChat()}
        onOpenChat={(id) => void window.jackfruit.companion.openChat(id)}
        onDeleteChat={(id) => void window.jackfruit.history.delete(id)}
      />
    </aside>
  )
}
