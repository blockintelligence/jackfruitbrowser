import { useEffect, useRef } from 'react'
import { Markdown } from './Markdown'
import type { ChatMessage, CompanionMode } from './types'

const SUGGESTIONS = [
  { id: 'briefing' as const, label: 'Weekly briefing', hint: 'What changed' },
  { id: 'extract-sheet' as const, label: 'Extract to sheet', hint: 'CSV + table' },
  { id: 'jd-screen' as const, label: 'Screen vs JD', hint: 'Fit / gaps' },
  { id: 'page-watch' as const, label: 'Watch this page', hint: 'Alert on change' }
]

export function ChatTranscript({
  messages,
  statusChip,
  pageTitle,
  mode,
  onSkill,
  onOpenUrl,
  onMode,
  onEditUser
}: {
  messages: ChatMessage[]
  statusChip?: string
  pageTitle?: string
  mode?: CompanionMode
  onSkill?: (skill: string) => void
  onOpenUrl?: (url: string) => void
  onMode?: (mode: CompanionMode) => void
  onEditUser?: (content: string) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages, statusChip])

  if (!messages.length && !statusChip) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-6">
        <div
          className="pointer-events-none absolute inset-x-6 top-10 h-32 rounded-full blur-3xl"
          style={{ background: 'var(--glow)' }}
        />
        <p className="relative text-[16px] font-semibold tracking-tight text-[var(--text)]">Jack can see this page</p>
        <p className="relative mt-1.5 max-w-[260px] text-center text-[12px] leading-relaxed text-[var(--muted)]">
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
    <div ref={scroller} className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-4">
      {mode === 'ask' && visible.some((m) => m.role === 'user') ? (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--bark-2)]/80 px-3 py-2 text-[11px] leading-relaxed text-[var(--muted)]">
          <span className="font-medium text-[var(--text)]">Ask mode</span> answers questions only.{' '}
          <button
            type="button"
            className="font-medium text-[var(--flesh)] underline-offset-2 hover:underline"
            onClick={() => onMode?.('agent')}
          >
            Switch to Agent
          </button>{' '}
          when you want Jack to open pages and click for you.
        </div>
      ) : null}
      {visible.map((m) => (
        <article
          key={m.id}
          className={
            m.role === 'user'
              ? `ml-6 rounded-2xl bg-[var(--flesh)] px-3.5 py-2.5 text-[var(--ink)] shadow-[0_1px_0_rgba(0,0,0,0.06)] ${
                  m.status === 'queued' ? 'opacity-70 ring-1 ring-[var(--ink)]/15' : ''
                }`
              : m.role === 'system'
                ? 'rounded-xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2 text-[var(--muted)]'
                : 'mr-3 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] px-3.5 py-3 text-[var(--text)] shadow-[inset_0_1px_0_rgba(246,241,230,0.04)]'
          }
        >
          {m.attachments?.length ? (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {m.attachments.map((a) =>
                a.previewUrl ? (
                  <img
                    key={a.id}
                    src={a.previewUrl}
                    alt={a.name || 'attachment'}
                    className="h-16 max-w-[140px] rounded-lg object-cover ring-1 ring-[var(--ink)]/10"
                  />
                ) : (
                  <span key={a.id} className="rounded-lg bg-[var(--ink)]/10 px-2 py-1 text-[10px] font-medium">
                    {a.name || 'image'}
                  </span>
                )
              )}
            </div>
          ) : null}
          <Markdown
            text={m.content}
            tone={m.role === 'user' ? 'user' : m.role === 'system' ? 'system' : 'assistant'}
            onOpenUrl={onOpenUrl}
          />
          {m.role === 'user' && m.status === 'queued' ? (
            <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--ink)]/60">Queued</div>
          ) : null}
          {m.role === 'user' && m.status !== 'queued' && onEditUser ? (
            <button
              type="button"
              onClick={() => onEditUser(m.content)}
              className="mt-1.5 text-[10px] font-semibold text-[var(--ink)]/70 underline-offset-2 hover:text-[var(--ink)] hover:underline"
            >
              Edit & resend
            </button>
          ) : null}
          {m.streaming ? (
            <span className="mt-2 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--flesh)]" />
          ) : null}
        </article>
      ))}
      {statusChip ? (
        <div className="flex items-center gap-2 px-1 pb-1 text-[11px] text-[var(--muted)]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--flesh)]" />
          {statusChip}
        </div>
      ) : null}
    </div>
  )
}
