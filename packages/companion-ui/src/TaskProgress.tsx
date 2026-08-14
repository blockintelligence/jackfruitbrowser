export interface TaskStep {
  id: string
  label: string
  status: 'active' | 'done' | 'error'
}

export function TaskProgress({ steps, busy }: { steps: TaskStep[]; busy: boolean }) {
  if (!steps.length) return null

  const active = steps.find((s) => s.status === 'active')
  const doneCount = steps.filter((s) => s.status === 'done').length
  const pct = steps.length ? Math.round(((doneCount + (busy && active ? 0.35 : active ? 0 : 1)) / steps.length) * 100) : 0

  return (
    <div className="mx-3 mb-2 shrink-0 overflow-hidden rounded-2xl border border-[var(--flesh)]/25 bg-[var(--bark-2)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--flesh)]">
            {busy ? 'Working' : 'Progress'}
          </div>
          <div className="mt-0.5 truncate text-[12px] text-[var(--text)]">
            {active?.label || steps[steps.length - 1]?.label || 'Done'}
          </div>
        </div>
        <div className="shrink-0 text-[10px] tabular-nums text-[var(--muted)]">
          {doneCount}/{steps.length}
        </div>
      </div>
      <div className="h-1 bg-[var(--bark)]">
        <div
          className="h-full bg-[var(--flesh)] transition-[width] duration-300 ease-out"
          style={{ width: `${Math.min(100, Math.max(8, pct))}%` }}
        />
      </div>
      <ol className="max-h-[140px] space-y-1 overflow-y-auto px-3 py-2.5">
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
              {step.status === 'done' ? '✓' : step.status === 'error' ? '!' : '·'}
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
              {step.label}
              {step.status === 'active' && busy ? (
                <span className="ml-1 inline-block h-1 w-1 animate-pulse rounded-full bg-[var(--flesh)] align-middle" />
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
