import { useRef, useState, type ReactNode } from 'react'
import { Approvals } from './Approvals'
import { AskQuestionsCard } from './AskQuestions'
import { ChatTranscript } from './Chat'
import { Composer } from './Composer'
import { HistoryList } from './History'
import { SettingsPanel } from './Settings'
import { TaskProgress } from './TaskProgress'
import type { CompanionProps } from './types'

export function Companion(props: CompanionProps & { mascot?: ReactNode }) {
  const [tab, setTab] = useState<'chat' | 'history' | 'settings'>('chat')
  const [editDraft, setEditDraft] = useState<string | null>(null)
  const ready = props.connection.connected || props.connection.loggedIn
  const steps = props.taskSteps ?? []
  const queue = props.queue ?? []

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-[var(--bark)] text-[var(--text)] [overscroll-behavior:none]">
      <header className="shrink-0 border-b border-[var(--line)] px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="shrink-0">{props.mascot}</div>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold tracking-tight">
              {props.taskTitle ? `Jack / ${props.taskTitle}` : 'Jack'}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ready ? 'bg-[#7dcf6e]' : 'bg-[#e2b344]'}`} />
              <span className="truncate">{ready ? 'Connected' : props.connection.message}</span>
            </div>
          </div>
          {tab === 'chat' ? (
            <div className="flex shrink-0 items-center gap-1">
              <CompanionSwitch
                companions={props.companions || []}
                activeId={props.activeCompanionId || 'jack'}
                onSwitch={props.onSwitchCompanion}
                onCreate={props.onCreateCompanion}
              />
              <button
                type="button"
                onClick={props.onNewChat}
                className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--text)]"
              >
                New
              </button>
            </div>
          ) : null}
        </div>
        <div className="mt-2.5 flex w-full rounded-full bg-[var(--bark-2)] p-[3px] ring-1 ring-[var(--line)]">
          {(
            [
              ['chat', 'Chat'],
              ['history', 'History'],
              ['settings', 'Connect']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-w-0 flex-1 rounded-full px-2 py-1.5 text-[11px] font-medium ${
                tab === id ? 'bg-[var(--bark-3)] text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {tab === 'settings' ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SettingsPanel
            connection={props.connection}
            settings={props.settings}
            onConnect={props.onConnect}
            onSaveSettings={props.onSaveSettings}
            onCopyMcp={props.onCopyMcp}
            extraMcpServers={props.extraMcpServers}
            onSaveMcpServers={props.onSaveMcpServers}
          />
        </div>
      ) : tab === 'history' ? (
        <HistoryList
          items={props.history}
          activeId={props.conversationId}
          onOpen={(id) => {
            props.onOpenChat(id)
            setTab('chat')
          }}
          onNew={() => {
            props.onNewChat()
            setTab('chat')
          }}
          onDelete={props.onDeleteChat}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ChatTranscript
            messages={props.messages}
            statusChip={steps.length ? undefined : props.statusChip}
            pageTitle={props.pageTitle}
            mode={props.mode}
            onSkill={(id) => {
              const skill = props.skills.find((s) => s.id === id)
              if (skill) props.onRunSkill(skill)
            }}
            onOpenUrl={props.onOpenUrl}
            onMode={props.onMode}
            onEditUser={(content) => setEditDraft(content)}
          />
          {props.plan ? (
            <div className="mx-3 mb-2 shrink-0 rounded-2xl border border-[var(--flesh)]/30 bg-[var(--bark-2)] p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--flesh)]">Plan</div>
              <p className="mt-1.5 text-[14px] font-medium text-[var(--text)]">
                {props.plan.name || 'Proposed plan'}
              </p>
              {props.plan.overview ? (
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--muted)]">{props.plan.overview}</p>
              ) : null}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
                  onClick={() => props.onPlan(props.plan!.requestId, true)}
                >
                  Accept plan
                </button>
                <button
                  type="button"
                  className="rounded-full px-3.5 py-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
                  onClick={() => props.onPlan(props.plan!.requestId, false)}
                >
                  Reject
                </button>
              </div>
            </div>
          ) : null}
          {props.askQuestions ? (
            <AskQuestionsCard
              requestId={props.askQuestions.requestId}
              title={props.askQuestions.title}
              questions={props.askQuestions.questions}
              onAnswer={props.onAnswerQuestion}
            />
          ) : null}
          <Approvals approvals={props.approvals} onApprove={props.onApprove} />
          {props.busy || steps.length > 0 ? (
            <TaskProgress steps={steps} busy={props.busy} todos={props.todos} />
          ) : null}
          <FilesAndMeetings
            files={props.workspaceFiles || []}
            meetingActive={Boolean(props.meetingActive)}
            onOpen={props.onOpenWorkspaceFile}
            onStartMeeting={props.onStartMeeting}
            onStopMeeting={props.onStopMeeting}
          />
          <Composer
            mode={props.mode}
            model={props.model}
            busy={props.busy}
            skills={props.skills}
            queue={queue}
            draftText={editDraft}
            onDraftConsumed={() => setEditDraft(null)}
            onSend={props.onSend}
            onCancel={props.onCancel}
            onMode={props.onMode}
            onModel={props.onModel}
            onRunSkill={props.onRunSkill}
            onSaveSkill={props.onSaveSkill}
            onDeleteSkill={props.onDeleteSkill}
            onQueueClear={props.onQueueClear}
            onQueueRemove={props.onQueueRemove}
            onQueueMove={props.onQueueMove}
            automationMode={props.automationMode}
            onAutomationMode={props.onAutomationMode}
          />
        </div>
      )}
    </div>
  )
}

function CompanionSwitch({
  companions,
  activeId,
  onSwitch,
  onCreate
}: {
  companions: Array<{ id: string; name: string }>
  activeId: string
  onSwitch?: (id: string) => void
  onCreate?: (name: string) => void
}) {
  const [open, setOpen] = useState(false)
  const current = companions.find((c) => c.id === activeId)?.name || 'Jack'
  return (
    <div className="relative">
      <button
        type="button"
        title="Switch companion"
        onClick={() => setOpen((v) => !v)}
        className="rounded-full px-2 py-1 text-[11px] text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--text)]"
      >
        ⚙
      </button>
      {open ? (
        <div className="absolute right-0 z-30 mt-1 w-48 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] py-1 shadow-xl">
          <div className="px-3 py-1 text-[10px] uppercase tracking-wide text-[var(--muted)]">Switch companion</div>
          {(companions.length ? companions : [{ id: 'jack', name: 'Jack' }]).map((c) => (
            <button
              key={c.id}
              type="button"
              className={`block w-full px-3 py-1.5 text-left text-[12px] ${c.id === activeId ? 'text-[var(--flesh)]' : 'text-[var(--text)] hover:bg-[var(--bark-3)]'}`}
              onClick={() => {
                onSwitch?.(c.id)
                setOpen(false)
              }}
            >
              {c.name}
            </button>
          ))}
          <button
            type="button"
            className="mt-1 block w-full px-3 py-1.5 text-left text-[12px] text-[var(--flesh)]"
            onClick={() => {
              const name = window.prompt('Companion name', current === 'Jack' ? 'Simon' : 'New companion')
              if (name?.trim()) onCreate?.(name.trim())
              setOpen(false)
            }}
          >
            + New profile
          </button>
        </div>
      ) : null}
    </div>
  )
}

function FilesAndMeetings({
  files,
  meetingActive,
  onOpen,
  onStartMeeting,
  onStopMeeting
}: {
  files: Array<{ path: string; name: string }>
  meetingActive: boolean
  onOpen?: (path: string) => void
  onStartMeeting?: () => void
  onStopMeeting?: (payload: { transcript: string; startedAt: number; title?: string; audioBase64?: string }) => void
}) {
  const [startedAt, setStartedAt] = useState(0)
  const [note, setNote] = useState('')
  const recRef = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])

  const stopMeeting = async (): Promise<void> => {
    const rec = recRef.current
    recRef.current = null
    const started = startedAt || Date.now() - 1000
    const transcript = note
    const send = (audioBase64?: string) => {
      onStopMeeting?.({ transcript, startedAt: started, title: 'Meeting', audioBase64 })
      setStartedAt(0)
      setNote('')
    }
    if (rec && rec.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve()
        rec.stop()
      })
      rec.stream.getTracks().forEach((t) => t.stop())
      if (chunks.current.length) {
        const blob = new Blob(chunks.current, { type: 'audio/webm' })
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader()
          fr.onload = () => resolve(String(fr.result || ''))
          fr.onerror = () => reject(fr.error)
          fr.readAsDataURL(blob)
        })
        const audioBase64 = dataUrl.split(',')[1]
        send(audioBase64)
        chunks.current = []
        return
      }
    }
    send()
  }

  return (
    <div className="mx-3 mb-2 shrink-0 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2">
      <div className="flex items-center justify-between">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Files</div>
        <button
          type="button"
          className="rounded-full px-2 py-0.5 text-[10px] text-[var(--muted)] ring-1 ring-[var(--line)]"
          onClick={() => {
            if (meetingActive || startedAt) {
              void stopMeeting()
            } else {
              onStartMeeting?.()
              setStartedAt(Date.now())
              chunks.current = []
              void navigator.mediaDevices
                ?.getUserMedia({ audio: true })
                .then((stream) => {
                  const rec = new MediaRecorder(stream)
                  rec.ondataavailable = (ev) => {
                    if (ev.data.size) chunks.current.push(ev.data)
                  }
                  rec.start(1000)
                  recRef.current = rec
                })
                .catch(() => undefined)
              const w = window as unknown as {
                webkitSpeechRecognition?: new () => {
                  continuous: boolean
                  interimResults: boolean
                  start: () => void
                  stop: () => void
                  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null
                }
              }
              const SR = w.webkitSpeechRecognition
              if (SR) {
                const rec = new SR()
                rec.continuous = true
                rec.interimResults = true
                rec.onresult = (ev) => {
                  const text = Array.from(ev.results)
                    .map((r) => r[0].transcript)
                    .join(' ')
                  setNote(text)
                }
                rec.start()
              }
            }
          }}
        >
          {meetingActive || startedAt ? 'Stop notes' : 'Meeting notes'}
        </button>
      </div>
      {startedAt ? (
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Transcript (speak or type; Web Speech if available)"
          className="mt-2 h-16 w-full resize-none rounded-xl bg-[var(--bark)] px-2 py-1.5 text-[11px] outline-none"
        />
      ) : null}
      <div className="mt-1.5 max-h-20 space-y-0.5 overflow-y-auto">
        {files.length ? (
          files.slice(0, 8).map((f) => (
            <button
              key={f.path}
              type="button"
              className="block w-full truncate rounded-lg px-1 py-0.5 text-left text-[11px] text-[var(--text)] hover:bg-[var(--bark-3)]"
              onClick={() => onOpen?.(f.path)}
            >
              {f.path.includes('merged-') ? 'Merged table · ' : ''}
              {f.name}
            </button>
          ))
        ) : (
          <p className="text-[10px] text-[var(--muted)]">Workspace extracts land here.</p>
        )}
      </div>
    </div>
  )
}
