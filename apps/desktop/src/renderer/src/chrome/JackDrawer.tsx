import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import {
  Companion,
  type ApprovalCard,
  type ChatMessage,
  type CompanionMode,
  type CompanionProps,
  type ConnectionState,
  type HistoryItem,
  type JackMood,
  type QueueItem,
  type SkillItem,
  type TaskStep
} from '@jackfruit/companion-ui'

interface CompanionState {
  messages: ChatMessage[]
  mode: CompanionMode
  model?: string
  busy: boolean
  statusChip?: string
  conversationId?: string
  history?: HistoryItem[]
  skills?: SkillItem[]
  taskSteps?: TaskStep[]
  queue?: QueueItem[]
  page: { url: string; title: string } | null
  settings: {
    kind: 'cursor-acp' | 'openai-compatible'
    openaiBaseUrl?: string
    openaiApiKey?: string
    openaiModel?: string
    acpBinary?: string
    acpModel?: string
  }
  connection: ConnectionState
}

export function JackDrawer({
  open,
  width,
  mascot,
  mood,
  onAskingChange,
  onWidthChange
}: {
  open: boolean
  width: number
  mascot: ReactNode
  mood: JackMood
  onAskingChange?: (asking: boolean) => void
  onWidthChange?: (width: number) => void
}) {
  const [state, setState] = useState<CompanionState | null>(null)
  const [approvals, setApprovals] = useState<ApprovalCard[]>([])
  const [askQuestions, setAskQuestions] = useState<{
    requestId: number
    title?: string
    questions: Array<{
      id: string
      prompt: string
      options: Array<{ id: string; label: string }>
      allowMultiple?: boolean
    }>
  } | null>(null)
  const [plan, setPlan] = useState<{ requestId: number; name?: string; overview?: string; plan: string } | null>(null)
  const drag = useRef<{ startX: number; startW: number } | null>(null)
  const liveWidth = useRef(width)
  const raf = useRef(0)

  useEffect(() => {
    liveWidth.current = width
  }, [width])

  useEffect(() => {
    const offState = window.jackfruit.on('companion:state', (payload) => setState(payload as CompanionState))
    const offAppr = window.jackfruit.on('approvals:request', (payload) => {
      setApprovals((prev) => [...prev, payload as ApprovalCard])
    })
    const offQ = window.jackfruit.on('acp:ask_question', (payload) => {
      const p = payload as {
        requestId: number
        payload: {
          title?: string
          questions: Array<{
            id: string
            prompt: string
            options: Array<{ id: string; label: string }>
            allowMultiple?: boolean
          }>
        }
      }
      setAskQuestions({ requestId: p.requestId, title: p.payload?.title, questions: p.payload?.questions || [] })
    })
    const offPlan = window.jackfruit.on('acp:create_plan', (payload) => {
      const p = payload as { requestId: number; payload: { name?: string; overview?: string; plan: string } }
      setPlan({ requestId: p.requestId, ...p.payload })
    })
    const offPerm = window.jackfruit.on('acp:permission', (payload) => {
      const p = payload as { requestId: number; summary?: string }
      setApprovals((prev) => [
        ...prev,
        {
          id: `acp:${p.requestId}`,
          tool: 'cursor-agent',
          summary: p.summary || 'Jack wants to run a sensitive action. Allow this step?',
          destructive: true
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
    onAskingChange?.(approvals.length > 0 || Boolean(askQuestions) || Boolean(plan))
  }, [approvals, askQuestions, plan, onAskingChange])

  const onResizeStart = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault()
      drag.current = { startX: e.clientX, startW: width }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    [width]
  )

  const onResizeMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!drag.current) return
      const next = drag.current.startW + (drag.current.startX - e.clientX)
      liveWidth.current = next
      onWidthChange?.(next)
      if (raf.current) return
      raf.current = requestAnimationFrame(() => {
        raf.current = 0
        void window.jackfruit.layout.setCompanionWidth(liveWidth.current, false)
      })
    },
    [onWidthChange]
  )

  const onResizeEnd = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    const next = drag.current.startW + (drag.current.startX - e.clientX)
    drag.current = null
    if (raf.current) {
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
    void window.jackfruit.layout.setCompanionWidth(next, true)
  }, [])

  const settings = useMemo(
    () => ({
      kind: state?.settings.kind || 'cursor-acp',
      openaiBaseUrl: state?.settings.openaiBaseUrl || 'http://127.0.0.1:11434/v1',
      openaiApiKey: state?.settings.openaiApiKey || '',
      openaiModel: state?.settings.openaiModel || 'llama3.2',
      acpBinary: state?.settings.acpBinary || '',
      acpModel: state?.settings.acpModel || state?.model || 'auto'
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
    <aside
      className="relative h-full shrink-0 overflow-hidden border-l border-[var(--line)] bg-[var(--bark)] [overscroll-behavior:contain]"
      style={{ width }}
      onPointerEnter={() => void window.jackfruit.layout.focusChrome()}
      onWheel={() => void window.jackfruit.layout.focusChrome()}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Jack sidebar"
        title="Drag to resize"
        onPointerDown={onResizeStart}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeEnd}
        onPointerCancel={onResizeEnd}
        className="group/resize absolute inset-y-0 -left-1.5 z-20 flex w-3 cursor-col-resize touch-none items-center justify-center"
      >
        <span className="h-10 w-1 rounded-full bg-[var(--line)] opacity-0 transition group-hover/resize:opacity-100 group-active/resize:bg-[var(--flesh)] group-active/resize:opacity-100" />
      </div>
      <Companion
        messages={state?.messages ?? []}
        mode={state?.mode ?? 'ask'}
        model={state?.model || state?.settings.acpModel || 'auto'}
        busy={Boolean(state?.busy)}
        statusChip={state?.statusChip}
        mood={mood}
        mascot={mascot}
        connection={connection}
        approvals={approvals}
        askQuestions={askQuestions}
        plan={plan}
        settings={settings}
        skills={state?.skills ?? []}
        taskSteps={state?.taskSteps ?? []}
        todos={(state as CompanionState & { todos?: Array<{ id: string; content: string; status: string }> }).todos}
        taskTitle={(state as CompanionState & { taskTitle?: string }).taskTitle}
        queue={state?.queue ?? []}
        history={state?.history ?? []}
        conversationId={state?.conversationId}
        pageUrl={state?.page?.url ?? ''}
        pageTitle={state?.page?.title ?? ''}
        workspaceFiles={(state as CompanionState & { workspaceFiles?: Array<{ path: string; name: string }> }).workspaceFiles}
        companions={(state as CompanionState & { companions?: Array<{ id: string; name: string }> }).companions}
        activeCompanionId={(state as CompanionState & { activeCompanionId?: string }).activeCompanionId}
        extraMcpServers={(state as CompanionState & { extraMcpServers?: Array<{ name: string; command: string; args: string[] }> }).extraMcpServers}
        meetingActive={Boolean((state as CompanionState & { meetingActive?: boolean }).meetingActive)}
        onSend={(payload) => void window.jackfruit.companion.send(payload)}
        onCancel={() => void window.jackfruit.companion.cancel()}
        onMode={(m) => void window.jackfruit.companion.setMode(m)}
        onModel={(m) => void window.jackfruit.companion.setModel(m)}
        automationMode={
          (state as CompanionState & { automationMode?: 'permissioned' | 'complete' }).automationMode ||
          'permissioned'
        }
        agentTask={(state as CompanionState & { agentTask?: CompanionProps['agentTask'] }).agentTask}
        onAutomationMode={(m) => void window.jackfruit.companion.setAutomationMode(m)}
        onRunSkill={(skill) => void window.jackfruit.companion.skill(skill)}
        onSaveSkill={(skill) => void window.jackfruit.skills.save(skill)}
        onDeleteSkill={(id) => void window.jackfruit.skills.delete(id)}
        onQueueClear={() => void window.jackfruit.companion.queueClear()}
        onQueueRemove={(id) => void window.jackfruit.companion.queueRemove(id)}
        onQueueMove={(id, direction) => void window.jackfruit.companion.queueMove(id, direction)}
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
        onOpenUrl={(url) => void window.jackfruit.tabs.create(url)}
        onSwitchCompanion={(id) => void window.jackfruit.companions.switch(id)}
        onCreateCompanion={(name) => void window.jackfruit.companions.create(name)}
        onOpenWorkspaceFile={(path) => void window.jackfruit.workspace.open(path)}
        onSaveMcpServers={(servers) => void window.jackfruit.mcpServers.save(servers)}
        onStartMeeting={() => void window.jackfruit.meetings.start()}
        onStopMeeting={(payload) => void window.jackfruit.meetings.stop(payload)}
      />
    </aside>
  )
}
