import { useState, type FormEvent, type KeyboardEvent } from 'react'
import type { CompanionMode } from './types'

const SKILLS = [
  { id: 'summarize' as const, label: 'Summarize' },
  { id: 'extract' as const, label: 'Extract' },
  { id: 'translate' as const, label: 'Translate' },
  { id: 'explain' as const, label: 'Explain' }
]

const MODES: Array<{ id: CompanionMode; label: string }> = [
  { id: 'ask', label: 'Ask' },
  { id: 'plan', label: 'Plan' },
  { id: 'agent', label: 'Agent' }
]

export function Composer({
  mode,
  busy,
  onSend,
  onCancel,
  onMode,
  onSkill
}: {
  mode: CompanionMode
  busy: boolean
  onSend: (text: string) => void
  onCancel: () => void
  onMode: (mode: CompanionMode) => void
  onSkill: (skill: 'summarize' | 'extract' | 'translate' | 'explain') => void
}) {
  const [value, setValue] = useState('')

  const submit = (e?: FormEvent): void => {
    e?.preventDefault()
    const text = value.trim()
    if (!text || busy) return
    onSend(text)
    setValue('')
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <form onSubmit={submit} className="border-t border-[var(--line)] bg-[var(--bark)]/80 p-3">
      <div className="mb-2.5 flex rounded-full bg-[var(--bark-2)] p-[3px] ring-1 ring-[var(--line)]">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onMode(m.id)}
            className={
              mode === m.id
                ? 'flex-1 rounded-full bg-[var(--flesh)] py-1.5 text-[11px] font-semibold text-[var(--ink)]'
                : 'flex-1 rounded-full py-1.5 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--text)]'
            }
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {SKILLS.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={busy}
            onClick={() => onSkill(s.id)}
            className="rounded-full bg-[var(--bark-2)] px-2.5 py-1 text-[11px] text-[var(--muted)] ring-1 ring-[var(--line)] transition hover:text-[var(--text)] hover:ring-[var(--flesh)]/40 disabled:opacity-40"
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="rounded-[20px] bg-[var(--bark-2)] p-2 ring-1 ring-[var(--line)] focus-within:ring-[var(--flesh)]/55">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKey}
          placeholder={mode === 'agent' ? 'Tell Jack what to do on this page…' : 'Ask Jack about this page…'}
          rows={3}
          className="w-full resize-none bg-transparent px-2 pt-1.5 text-[13px] leading-relaxed text-[var(--text)] outline-none placeholder:text-[var(--muted)]"
        />
        <div className="flex items-center justify-end px-1 pb-0.5">
          {busy ? (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-full bg-[var(--bark-3)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--text)]"
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!value.trim()}
              className="rounded-full bg-[var(--flesh)] px-4 py-1.5 text-[12px] font-semibold text-[var(--ink)] disabled:opacity-40"
            >
              Send
            </button>
          )}
        </div>
      </div>
    </form>
  )
}
