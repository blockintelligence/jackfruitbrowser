import type { ApprovalCard } from './types'

export function Approvals({
  approvals,
  onApprove
}: {
  approvals: ApprovalCard[]
  onApprove: (id: string, allow: boolean) => void
}) {
  if (!approvals.length) return null
  return (
    <div className="min-h-0 max-h-[40vh] shrink-0 space-y-2 overflow-y-auto px-3 pb-2 [overscroll-behavior:contain]">
      {approvals.map((a) => (
        <div key={a.id} className="rounded-2xl border border-[var(--flesh)]/30 bg-[var(--bark-2)] p-3.5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--flesh)]">
            {a.destructive ? 'Needs you' : 'Jack is asking'}
          </div>
          <p className="mt-1.5 text-[13px] leading-snug text-[var(--text)]">{a.summary}</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => onApprove(a.id, true)}
              className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
            >
              Allow
            </button>
            <button
              type="button"
              onClick={() => onApprove(a.id, false)}
              className="rounded-full px-3.5 py-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
            >
              Not now
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
