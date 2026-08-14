import { useState, type ReactNode } from 'react'
import { Approvals } from './Approvals'
import { ChatTranscript } from './Chat'
import { Composer } from './Composer'
import { HistoryList } from './History'
import { SettingsPanel } from './Settings'
import type { CompanionProps } from './types'

export function Companion(props: CompanionProps & { mascot?: ReactNode }) {
  const [tab, setTab] = useState<'chat' | 'history' | 'settings'>('chat')
  const ready = props.connection.connected || props.connection.loggedIn

  return (
    <div className="flex h-full flex-col bg-[var(--bark)] text-[var(--text)]">
      <header className="flex items-center gap-2.5 border-b border-[var(--line)] px-3 py-3">
        <div className="shrink-0">{props.mascot}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold tracking-tight">Jack</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
            <span className={`h-1.5 w-1.5 rounded-full ${ready ? 'bg-[#7dcf6e]' : 'bg-[#e2b344]'}`} />
            {ready ? 'Connected' : props.connection.message}
          </div>
        </div>
        <div className="flex rounded-full bg-[var(--bark-2)] p-[3px] ring-1 ring-[var(--line)]">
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
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                tab === id ? 'bg-[var(--bark-3)] text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {tab === 'settings' ? (
        <SettingsPanel
          connection={props.connection}
          settings={props.settings}
          onConnect={props.onConnect}
          onSaveSettings={props.onSaveSettings}
          onCopyMcp={props.onCopyMcp}
        />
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
        <>
          <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-1.5">
            <button
              type="button"
              onClick={() => setTab('history')}
              className="text-[11px] text-[var(--muted)] hover:text-[var(--text)]"
            >
              Past chats
            </button>
            <button
              type="button"
              onClick={props.onNewChat}
              className="rounded-full bg-[var(--bark-3)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] ring-1 ring-[var(--line)]"
            >
              New chat
            </button>
          </div>
          <ChatTranscript
            messages={props.messages}
            statusChip={props.statusChip}
            pageTitle={props.pageTitle}
            onSkill={props.onSkill}
          />
          {props.plan ? (
            <div className="mx-3 mb-2 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--flesh)]">Plan</div>
              <p className="mt-1 text-[13px] text-[var(--text)]">{props.plan.overview || props.plan.name}</p>
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
                  onClick={() => props.onPlan(props.plan!.requestId, true)}
                >
                  Accept
                </button>
                <button
                  type="button"
                  className="rounded-full px-3.5 py-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
                  onClick={() => props.onPlan(props.plan!.requestId, false)}
                >
                  Not now
                </button>
              </div>
            </div>
          ) : null}
          {props.askQuestions ? (
            <div className="mx-3 mb-2 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--flesh)]">
                {props.askQuestions.title || 'Jack has a question'}
              </div>
              {props.askQuestions.questions.map((q) => (
                <div key={q.id} className="mt-2">
                  <p className="text-[13px] text-[var(--text)]">{q.prompt}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {q.options.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        className="rounded-full bg-[var(--bark-3)] px-2.5 py-1 text-[11px] text-[var(--text)] ring-1 ring-[var(--line)]"
                        onClick={() =>
                          props.onAnswerQuestion(props.askQuestions!.requestId, [
                            { questionId: q.id, selectedOptionIds: [o.id] }
                          ])
                        }
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          <Approvals approvals={props.approvals} onApprove={props.onApprove} />
          <Composer
            mode={props.mode}
            busy={props.busy}
            onSend={props.onSend}
            onCancel={props.onCancel}
            onMode={props.onMode}
            onSkill={props.onSkill}
          />
        </>
      )}
    </div>
  )
}
