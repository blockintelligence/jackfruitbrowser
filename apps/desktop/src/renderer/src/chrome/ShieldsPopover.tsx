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
  onMode
}: {
  open: boolean
  view: ShieldsView
  onClose: () => void
  onToggle: (enabled: boolean) => void
  onMode: (mode: 'standard' | 'aggressive') => void
}) {
  if (!open) return null
  return (
    <div className="absolute right-12 top-12 z-50 w-[320px] rounded-2xl border border-[var(--line)] bg-[var(--bark)] p-3.5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Shields</div>
          <div className="mt-0.5 text-[14px] font-semibold tracking-tight">{view.host || 'This site'}</div>
        </div>
        <button type="button" onClick={onClose} className="rounded-full px-2 text-[var(--muted)] hover:text-[var(--text)]">
          ×
        </button>
      </div>
      <label className="mt-3 flex items-center justify-between rounded-xl bg-[var(--bark-2)] px-3 py-2.5 text-[13px]">
        <span>Shields for this site</span>
        <input type="checkbox" checked={view.enabled} onChange={(e) => onToggle(e.target.checked)} />
      </label>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="Blocked" value={view.stats.blocked} />
        <Stat label="Ads" value={view.stats.ads} />
        <Stat label="Trackers" value={view.stats.trackers} />
      </div>
      <div className="mt-3 text-[11px] text-[var(--muted)]">Ads + trackers, third-party cookies, HTTPS-Only</div>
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
        Aggressive also blocks third-party scripts and adds fingerprint noise. Leave Standard on for speed.
      </p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-[var(--bark-2)] px-2 py-2">
      <div className="text-[16px] font-semibold text-[var(--flesh)]">{value}</div>
      <div className="text-[10px] text-[var(--muted)]">{label}</div>
    </div>
  )
}
