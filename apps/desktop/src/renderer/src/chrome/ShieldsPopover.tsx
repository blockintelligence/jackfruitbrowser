export interface ShieldsView {
  mode: 'standard' | 'aggressive'
  enabled: boolean
  host: string
  stats: { blocked: number; ads: number; trackers: number }
}

export function ShieldsPopover({
  open,
  view,
  onClose,
  onToggle,
  onMode,
  onClearCookies
}: {
  open: boolean
  view: ShieldsView
  onClose: () => void
  onToggle: (enabled: boolean) => void
  onMode: (mode: 'standard' | 'aggressive') => void
  onClearCookies?: () => void
}) {
  if (!open) return null
  return (
    <div
      className="absolute right-0 top-[calc(100%+10px)] z-[80] w-[min(300px,calc(100vw-1.5rem))] rounded-2xl border border-[var(--line)] bg-[var(--bark)] p-3.5 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      role="dialog"
      aria-label="Shields"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Shields</div>
          <div className="mt-0.5 truncate text-[14px] font-semibold tracking-tight">{view.host || 'This site'}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-full px-2 py-0.5 text-[14px] text-[var(--muted)] hover:text-[var(--text)]"
        >
          ×
        </button>
      </div>
      <label className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[var(--bark-2)] px-3 py-2.5 text-[13px]">
        <span className="min-w-0 flex-1">Shields for this site</span>
        <input
          type="checkbox"
          checked={view.enabled}
          onChange={(e) => onToggle(e.target.checked)}
          className="shrink-0"
        />
      </label>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="Blocked" value={view.stats.blocked} />
        <Stat label="Ads" value={view.stats.ads} />
        <Stat label="Trackers" value={view.stats.trackers} />
      </div>
      <div className="mt-3 text-[11px] leading-snug text-[var(--muted)]">Ads + trackers, HTTPS-Only</div>
      <div className="mt-2 flex rounded-full bg-[var(--bark-2)] p-0.5">
        {(['standard', 'aggressive'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onMode(m)}
            className={
              view.mode === m
                ? 'flex-1 rounded-full bg-[var(--flesh)] py-1.5 text-[11px] font-semibold capitalize text-[var(--ink)]'
                : 'flex-1 rounded-full py-1.5 text-[11px] capitalize text-[var(--muted)]'
            }
          >
            {m === 'standard' ? 'Standard' : 'Aggressive'}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
        Use Standard for Google / LinkedIn sign-in. Aggressive blocks more third-party scripts.
      </p>
      <button
        type="button"
        className="mt-2 w-full rounded-full px-3 py-1.5 text-[11px] text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--text)]"
        onClick={() => onClearCookies?.()}
      >
        Clear cookies for this site
      </button>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-[var(--bark-2)] px-1.5 py-2">
      <div className="text-[16px] font-semibold tabular-nums text-[var(--flesh)]">{value}</div>
      <div className="truncate text-[10px] text-[var(--muted)]">{label}</div>
    </div>
  )
}
