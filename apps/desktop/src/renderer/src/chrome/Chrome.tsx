import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { JackMood } from '@jackfruit/companion-ui'
import { JackMascot } from '../mascot/JackMascot'
import { JackDrawer } from './JackDrawer'
import { ShieldsPopover, type ShieldsView } from './ShieldsPopover'

interface Tab {
  id: string
  url: string
  title: string
  favicon?: string
  active: boolean
  canGoBack: boolean
  canGoForward: boolean
  agentGroup?: string
}

type WindowKind = 'normal' | 'private' | 'tor'

export function Chrome() {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [companionOpen, setCompanionOpen] = useState(false)
  const [companionWidth, setCompanionWidth] = useState(380)
  const [kind, setKind] = useState<WindowKind>('normal')
  const [draft, setDraft] = useState('')
  const [omniboxFocused, setOmniboxFocused] = useState(false)
  const [shieldsOpen, setShieldsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [asking, setAsking] = useState(false)
  const [zoomFactor, setZoomFactor] = useState(1)
  const [shields, setShields] = useState<ShieldsView>({
    mode: 'standard',
    enabled: true,
    host: '',
    stats: { blocked: 0, ads: 0, trackers: 0 }
  })
  const inputRef = useRef<HTMLInputElement>(null)
  const active = tabs.find((t) => t.active)
  const jackTabs = tabs.filter((t) => t.agentGroup)

  useEffect(() => {
    void window.jackfruit.tabs.list().then(setTabs)
    void window.jackfruit.shields.get().then((v) => setShields(v as ShieldsView))
    void window.jackfruit.zoom.get().then((z) => typeof z === 'number' && setZoomFactor(z))
    return window.jackfruit.on('tabs:updated', (list) => setTabs(list as Tab[]))
  }, [])

  useEffect(() => {
    const offLayout = window.jackfruit.on('layout:updated', (payload) => {
      const p = payload as { companionOpen?: boolean; companionWidth?: number; kind?: WindowKind }
      if (typeof p.companionOpen === 'boolean') setCompanionOpen(p.companionOpen)
      if (typeof p.companionWidth === 'number') setCompanionWidth(p.companionWidth)
      if (p.kind) setKind(p.kind)
    })
    const offShields = window.jackfruit.on('shields:stats', (stats) => {
      setShields((s) => ({ ...s, stats: stats as ShieldsView['stats'] }))
    })
    const offZoom = window.jackfruit.on('zoom:updated', (z) => {
      if (typeof z === 'number') setZoomFactor(z)
    })
    const offState = window.jackfruit.on('companion:state', (payload) => {
      const p = payload as {
        busy?: boolean
        messages?: Array<{ streaming?: boolean }>
        companionOpen?: boolean
        companionWidth?: number
        windowKind?: WindowKind
        shields?: Partial<ShieldsView>
        zoomFactor?: number
      }
      setBusy(Boolean(p.busy))
      setStreaming(Boolean(p.messages?.at(-1)?.streaming))
      if (typeof p.companionOpen === 'boolean') setCompanionOpen(p.companionOpen)
      if (typeof p.companionWidth === 'number') setCompanionWidth(p.companionWidth)
      if (p.windowKind) setKind(p.windowKind)
      if (p.shields) setShields((s) => ({ ...s, ...p.shields }))
      if (typeof p.zoomFactor === 'number') setZoomFactor(p.zoomFactor)
    })
    return () => {
      offLayout()
      offShields()
      offZoom()
      offState()
    }
  }, [])

  useEffect(() => {
    return window.jackfruit.on('chrome:focusOmnibox', () => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
  }, [])

  useEffect(() => {
    if (active && document.activeElement !== inputRef.current) {
      setDraft(omniboxFocused ? active.url : prettyUrl(active.url))
    }
  }, [active?.url, active?.id, omniboxFocused])

  const mood: JackMood = useMemo(() => {
    if (!companionOpen) return 'sleep'
    if (asking) return 'ask'
    if (busy && streaming) return 'speak'
    if (busy) return 'think'
    return 'idle'
  }, [companionOpen, asking, busy, streaming])

  const mascot = (
    <JackMascot
      mood={mood}
      size={companionOpen ? 44 : 36}
      title={companionOpen ? 'Jack' : 'Open Jack'}
      onClick={() => {
        void window.jackfruit.layout.toggleCompanion()
        setShieldsOpen(false)
      }}
    />
  )

  const submit = (e?: FormEvent): void => {
    e?.preventDefault()
    void window.jackfruit.tabs.navigate(draft)
    inputRef.current?.blur()
  }

  const onOmniboxKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') {
      setDraft(prettyUrl(active?.url || ''))
      inputRef.current?.blur()
    }
  }

  const secure = isSecure(active?.url || '')
  const chromeBg = kind === 'tor' ? '#1a1424' : kind === 'private' ? '#16141f' : 'var(--bark)'

  return (
    <div className="relative flex h-full flex-col text-[var(--text)]" style={{ background: chromeBg }}>
      <div
        className="flex h-10 items-end gap-1 pr-3"
        style={{
          paddingLeft: navigator.userAgent.includes('Mac') ? 78 : 12,
          WebkitAppRegion: 'drag'
        } as never}
      >
        {kind !== 'normal' ? (
          <span
            className="mb-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
            style={{ WebkitAppRegion: 'no-drag', background: 'rgba(99,102,241,0.25)', color: '#c7d2fe' } as never}
          >
            {kind === 'tor' ? 'Tor via local SOCKS' : 'Private'}
          </span>
        ) : null}
        <div
          className="flex min-w-0 flex-1 items-end gap-1 overflow-hidden pb-0"
          style={{ WebkitAppRegion: 'no-drag' } as never}
        >
          {tabs.map((tab) => {
            const isJack = Boolean(tab.agentGroup)
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => window.jackfruit.tabs.select(tab.id)}
                title={isJack ? 'Opened by Jack' : tab.title}
                className={`group mb-0 flex max-w-[200px] min-w-[96px] items-center gap-2 rounded-t-2xl px-3 py-1.5 text-left text-[12px] ${
                  tab.active
                    ? isJack
                      ? 'bg-[var(--flesh)]/20 text-[var(--text)] ring-1 ring-[var(--flesh)]/40'
                      : 'bg-[var(--bark-2)] text-[var(--text)]'
                    : isJack
                      ? 'text-[var(--flesh)] hover:bg-[var(--flesh)]/10'
                      : 'text-[var(--muted)] hover:bg-[var(--bark-2)]/50'
                }`}
              >
                {tab.favicon ? (
                  <img src={tab.favicon} alt="" className="h-3.5 w-3.5 rounded-sm" />
                ) : (
                  <span
                    className={`h-3.5 w-3.5 rounded-sm ${isJack ? 'bg-[var(--flesh)]' : 'bg-[var(--flesh)]/70'}`}
                  />
                )}
                <span className="truncate">
                  {isJack ? '✦ ' : ''}
                  {tab.title || 'New tab'}
                </span>
                <span
                  role="button"
                  className="ml-auto hidden rounded-full px-1 text-[11px] group-hover:inline hover:bg-black/30"
                  onClick={(ev) => {
                    ev.stopPropagation()
                    void window.jackfruit.tabs.close(tab.id)
                  }}
                >
                  ×
                </span>
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => window.jackfruit.tabs.create()}
            className="mb-1 rounded-full px-2 py-1 text-[16px] text-[var(--muted)] hover:bg-[var(--bark-2)]"
          >
            +
          </button>
          {jackTabs.length > 0 ? (
            <button
              type="button"
              title="Close tabs Jack opened"
              onClick={() => void window.jackfruit.tabs.closeAgent()}
              className="mb-1 rounded-full px-2 py-1 text-[10px] font-medium text-[var(--muted)] hover:bg-[var(--bark-2)] hover:text-[var(--text)]"
            >
              Close Jack’s
            </button>
          ) : null}
        </div>
      </div>

      <div className="relative z-30 flex h-[52px] items-center gap-2 overflow-visible bg-[var(--bark-2)] px-3">
        <IconButton label="Back" disabled={!active?.canGoBack} onClick={() => window.jackfruit.tabs.back()}>
          ‹
        </IconButton>
        <IconButton label="Forward" disabled={!active?.canGoForward} onClick={() => window.jackfruit.tabs.forward()}>
          ›
        </IconButton>
        <IconButton label="Reload" onClick={() => window.jackfruit.tabs.reload()}>
          ↻
        </IconButton>
        <form onSubmit={submit} className="flex min-w-0 flex-1">
          <div className="flex h-9 w-full items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--bark)] px-3 focus-within:border-[var(--flesh)]">
            <span className={`text-[11px] font-semibold ${secure ? 'text-emerald-400' : 'text-amber-400'}`}>
              {secure ? '🔒' : 'Not secure'}
            </span>
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onOmniboxKey}
              onFocus={() => {
                setOmniboxFocused(true)
                setDraft(active?.url?.includes('newtab.html') || active?.url?.includes('settings.html') ? '' : active?.url || '')
              }}
              onBlur={() => setOmniboxFocused(false)}
              spellCheck={false}
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none"
              placeholder="Search or enter address"
            />
          </div>
        </form>
        <div className="relative shrink-0">
          <button
            type="button"
            aria-label="Shields"
            onClick={() => {
              void window.jackfruit.shields.get().then((v) => setShields(v as ShieldsView))
              setShieldsOpen((v) => !v)
            }}
            className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--bark)] px-2.5 text-[12px] text-[var(--flesh)]"
          >
            <span aria-hidden>🌿</span>
            <span className="tabular-nums">{shields.stats.blocked}</span>
          </button>
          <ShieldsPopover
            open={shieldsOpen}
            view={shields}
            onClose={() => setShieldsOpen(false)}
            onToggle={(enabled) => void window.jackfruit.shields.set({ enabled })}
            onMode={(mode) => void window.jackfruit.shields.set({ mode })}
          />
        </div>
        <button
          type="button"
          aria-label="Settings"
          title={`Settings · Zoom ${Math.round(zoomFactor * 100)}%`}
          onClick={() => {
            setShieldsOpen(false)
            void window.jackfruit.tabs.openSettings()
          }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bark)] text-[15px] text-[var(--text)] hover:text-[var(--flesh)]"
        >
          ⚙
        </button>
        {!companionOpen ? mascot : null}
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1" />
        <JackDrawer
          open={companionOpen}
          width={companionWidth}
          mascot={mascot}
          mood={mood}
          onAskingChange={setAsking}
          onWidthChange={(w) => setCompanionWidth(Math.min(560, Math.max(300, Math.round(w))))}
        />
      </div>
    </div>
  )
}

function IconButton({
  children,
  onClick,
  disabled,
  label
}: {
  children: string
  onClick: () => void
  disabled?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-8 w-8 rounded-full text-[18px] leading-none text-[var(--text)] hover:bg-[var(--bark)] disabled:opacity-30"
    >
      {children}
    </button>
  )
}

function prettyUrl(url: string): string {
  if (!url || url.includes('newtab.html') || url.includes('settings.html')) return ''
  try {
    const u = new URL(url)
    return u.host + (u.pathname === '/' ? '' : u.pathname)
  } catch {
    return url
  }
}

function isSecure(url: string): boolean {
  if (!url || url.includes('newtab.html') || url.includes('settings.html')) return true
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}
