import { useState, type ReactNode } from 'react'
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
    <div className="flex h-full min-w-0 flex-col bg-[var(--bark)] text-[var(--text)]">
      <header className="shrink-0 border-b border-[var(--line)] px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="shrink-0">{props.mascot}</div>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold tracking-tight">Jack</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ready ? 'bg-[#7dcf6e]' : 'bg-[#e2b344]'}`} />
              <span className="truncate">{ready ? 'Connected' : props.connection.message}</span>
            </div>
          </div>
          {tab === 'chat' ? (
            <button
              type="button"
              onClick={props.onNewChat}
              className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--text)]"
            >
              New
            </button>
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
        <div className="flex min-h-0 flex-1 flex-col">
          {(props.busy || steps.length > 0) && tab === 'chat' ? (
            <div className="pt-2">
              <TaskProgress steps={steps} busy={props.busy} />
            </div>
          ) : null}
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
          />
        </div>
      )}
    </div>
  )
}
