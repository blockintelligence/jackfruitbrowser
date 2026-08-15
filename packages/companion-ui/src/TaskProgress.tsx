import { useEffect, useState } from 'react'

export interface TaskStep {
  id: string
  label: string
  status: 'active' | 'done' | 'error'
  kind?: 'thought' | 'tool' | 'todo' | 'status'
}

export interface AgentTodo {
  id: string
  content: string
  status: string
}

export function TaskProgress({
  steps,
  busy,
  todos = []
}: {
  steps: TaskStep[]
  busy: boolean
  todos?: AgentTodo[]
}) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!busy) setOpen(false)
  }, [busy])

  if (!steps.length && !todos.length) return null

  const active = steps.find((s) => s.status === 'active')
  const latest = active || steps[steps.length - 1]
  const doneCount = steps.filter((s) => s.status === 'done').length
  const pct = steps.length
    ? Math.round(((doneCount + (busy && active ? 0.35 : active ? 0 : 1)) / steps.length) * 100)
    : 0

  return (
    <div className="mx-3 mb-2 shrink-0 overflow-hidden rounded-2xl border border-[var(--flesh)]/25 bg-[var(--bark-2)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${busy ? 'animate-pulse bg-[var(--flesh)]' : 'bg-[var(--muted)]'}`}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--flesh)]">
            {busy ? 'Working' : 'Progress'}
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-[var(--text)]">
            {latest?.label || 'Done'}
          </span>
        </span>
        <span className="shrink-0 text-[10px] tabular-nums text-[var(--muted)]">
          {doneCount}/{steps.length || todos.length}
        </span>
        <span className="shrink-0 text-[10px] text-[var(--muted)]" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
      </button>
      {steps.length ? (
        <div className="h-0.5 bg-[var(--bark)]">
          <div
            className="h-full bg-[var(--flesh)] transition-[width] duration-300 ease-out"
            style={{ width: `${Math.min(100, Math.max(8, pct))}%` }}
          />
        </div>
      ) : null}
      {open ? (
        <>
          {todos.length ? (
            <ul className="space-y-1 border-b border-[var(--line)] px-3 py-2">
              {todos.map((t) => {
                const done = t.status === 'completed' || t.status === 'done'
                return (
                  <li key={t.id} className="flex items-start gap-2 text-[11px]">
                    <span
                      className={`mt-0.5 h-3 w-3 shrink-0 rounded-sm border ${done ? 'border-[var(--flesh)] bg-[var(--flesh)]' : 'border-[var(--muted)]'}`}
                    />
                    <span className={done ? 'text-[var(--muted)] line-through' : 'text-[var(--text)]'}>{t.content}</span>
                  </li>
                )
              })}
            </ul>
          ) : null}
          <ol className="max-h-28 space-y-1 overflow-y-auto px-3 py-2">
            {steps.map((step) => (
              <li key={step.id} className="flex items-start gap-2 text-[11px] leading-snug">
                <span
                  className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                    step.status === 'done'
                      ? 'bg-[var(--flesh)] text-[var(--ink)]'
                      : step.status === 'error'
                        ? 'bg-[#e27d60] text-white'
                        : 'bg-[var(--bark-3)] text-[var(--flesh)] ring-1 ring-[var(--flesh)]/50'
                  }`}
                >
                  {step.kind === 'thought' ? '…' : step.status === 'done' ? '✓' : step.status === 'error' ? '!' : '·'}
                </span>
                <span
                  className={
                    step.status === 'active'
                      ? 'font-medium text-[var(--text)]'
                      : step.status === 'done'
                        ? 'text-[var(--muted)]'
                        : 'text-[#e27d60]'
                  }
                >
                  {step.kind === 'thought' ? (
                    <span className="mr-1 text-[10px] uppercase tracking-wide text-[var(--flesh)]/80">Thought</span>
                  ) : null}
                  {step.label}
                  {step.status === 'active' && busy ? (
                    <span className="ml-1 inline-block h-1 w-1 animate-pulse rounded-full bg-[var(--flesh)] align-middle" />
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  )
}
