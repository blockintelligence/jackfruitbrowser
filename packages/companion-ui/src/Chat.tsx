import type { ChatMessage } from './types'

const SUGGESTIONS = [
  { id: 'summarize' as const, label: 'Summarize', hint: 'A short briefing' },
  { id: 'extract' as const, label: 'Extract', hint: 'Names, links, data' },
  { id: 'translate' as const, label: 'Translate', hint: 'Into plain English' },
  { id: 'explain' as const, label: 'Explain', hint: 'No jargon' }
]

export function ChatTranscript({
  messages,
  statusChip,
  pageTitle,
  onSkill
}: {
  messages: ChatMessage[]
  statusChip?: string
  pageTitle?: string
  onSkill?: (skill: 'summarize' | 'extract' | 'translate' | 'explain') => void
}) {
  if (!messages.length && !statusChip) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-6">
        <div
          className="pointer-events-none absolute inset-x-8 top-8 h-36 rounded-full blur-3xl"
          style={{ background: 'var(--glow)' }}
        />
        <p className="relative text-[17px] font-semibold tracking-tight text-[var(--text)]">Jack can see this page</p>
        <p className="relative mt-1.5 max-w-[250px] text-center text-[12px] leading-relaxed text-[var(--muted)]">
          {pageTitle && pageTitle !== 'New tab'
            ? `Ready to help with “${pageTitle.slice(0, 48)}${pageTitle.length > 48 ? '…' : ''}”.`
            : 'Ask a question, or pick a skill. He only acts when you say so.'}
        </p>
        <div className="relative mt-5 grid w-full max-w-[300px] grid-cols-2 gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSkill?.(s.id)}
              className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2.5 text-left transition hover:border-[var(--flesh)]/35 hover:bg-[var(--bark-3)]"
            >
              <div className="text-[12px] font-medium text-[var(--text)]">{s.label}</div>
              <div className="mt-0.5 text-[10px] text-[var(--muted)]">{s.hint}</div>
            </button>
          ))}
        </div>
      </div>
    )
  }

  const visible = messages.filter((m) => m.role !== 'tool')

  return (
    <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-4">
      {visible.map((m) => (
        <article
          key={m.id}
          className={
            m.role === 'user'
              ? 'ml-8 rounded-[18px] bg-[var(--flesh)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink)]'
              : m.role === 'system'
                ? 'rounded-xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2 text-[12px] text-[var(--muted)]'
                : 'mr-5 rounded-[18px] border border-[var(--line)] bg-[var(--bark-2)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--text)]'
          }
        >
          <div className="select-text break-words [overflow-wrap:anywhere]">{m.content}</div>
          {m.streaming ? (
            <span className="mt-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--flesh)]" />
          ) : null}
        </article>
      ))}
      {statusChip ? (
        <div className="flex items-center gap-2 px-1 text-[11px] text-[var(--muted)]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--flesh)]" />
          {statusChip}
        </div>
      ) : null}
    </div>
  )
}
