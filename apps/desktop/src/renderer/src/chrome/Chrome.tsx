import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { JackMood } from '@jackfruit/companion-ui'
import { JackMascot } from '../mascot/JackMascot'
import { bindTheme } from '../theme'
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
  pinned?: boolean
  muted?: boolean
}

type WindowKind = 'normal' | 'private' | 'tor'

function raiseChromeOverlay(): void {
  document.documentElement.dataset.chromeOverlay = '1'
  void window.jackfruit.layout.setChromeOverlay(true)
}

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
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findCount, setFindCount] = useState('')
  const [bookmarkOpen, setBookmarkOpen] = useState(false)
  const [bookmarked, setBookmarked] = useState(false)
  const [bookmarkFolder, setBookmarkFolder] = useState('Bookmarks')
  const [bookmarkFolders, setBookmarkFolders] = useState<string[]>(['Bookmarks'])
  const [suggestions, setSuggestions] = useState<{
    bookmarks: Array<{ id: string; title: string; url: string; folder: string }>
    visits: Array<{ id: string; title: string; url: string }>
  }>({ bookmarks: [], visits: [] })
  const [downloads, setDownloads] = useState<
    Array<{ id: string; filename: string; state: string; received: number; total: number; path?: string; url: string }>
  >([])
  const [agentDriving, setAgentDriving] = useState(false)
  const [pwOffer, setPwOffer] = useState<{
    kind: 'fill' | 'save'
    url: string
    username?: string
    entries?: Array<{ id: string; username: string }>
  } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const findRef = useRef<HTMLInputElement>(null)
  const active = tabs.find((t) => t.active)
  const jackTabs = tabs.filter((t) => t.agentGroup)
  const showSuggestions =
    omniboxFocused && (suggestions.bookmarks.length > 0 || suggestions.visits.length > 0)
  const chromeOverlay = shieldsOpen || bookmarkOpen || findOpen || Boolean(pwOffer) || showSuggestions

  useEffect(() => {
    const offTheme = bindTheme()
    void window.jackfruit.tabs.list().then(setTabs)
    void window.jackfruit.shields.get().then((v) => setShields(v as ShieldsView))
    void window.jackfruit.zoom.get().then((z) => typeof z === 'number' && setZoomFactor(z))
    const offTabs = window.jackfruit.on('tabs:updated', (list) => setTabs(list as Tab[]))
    return () => {
      offTheme()
      offTabs()
    }
  }, [])

  useEffect(() => {
    const offLayout = window.jackfruit.on('layout:updated', (payload) => {
      const p = payload as { companionOpen?: boolean; companionWidth?: number; kind?: WindowKind; agentDriving?: boolean }
      if (typeof p.companionOpen === 'boolean') setCompanionOpen(p.companionOpen)
      if (typeof p.companionWidth === 'number') setCompanionWidth(p.companionWidth)
      if (p.kind) setKind(p.kind)
      if (typeof p.agentDriving === 'boolean') setAgentDriving(p.agentDriving)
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
        agentDriving?: boolean
      }
      setBusy(Boolean(p.busy))
      setStreaming(Boolean(p.messages?.at(-1)?.streaming))
      if (typeof p.companionOpen === 'boolean') setCompanionOpen(p.companionOpen)
      if (typeof p.companionWidth === 'number') setCompanionWidth(p.companionWidth)
      if (p.windowKind) setKind(p.windowKind)
      if (p.shields) setShields((s) => ({ ...s, ...p.shields }))
      if (typeof p.zoomFactor === 'number') setZoomFactor(p.zoomFactor)
      if (typeof p.agentDriving === 'boolean') setAgentDriving(p.agentDriving)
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
    const offFind = window.jackfruit.on('chrome:find', () => {
      raiseChromeOverlay()
      setFindOpen(true)
      setTimeout(() => findRef.current?.focus(), 20)
    })
    const offBm = window.jackfruit.on('chrome:bookmark', () => {
      raiseChromeOverlay()
      setBookmarkOpen(true)
    })
    const offMenu = window.jackfruit.on('chrome:bookmarksMenu', () => {
      raiseChromeOverlay()
      setBookmarkOpen(true)
    })
    const offFound = window.jackfruit.on('find:result', (payload) => {
      const r = payload as { activeMatchOrdinal?: number; matches?: number }
      if (r.matches != null) setFindCount(`${r.activeMatchOrdinal || 0}/${r.matches}`)
    })
    const offDl = window.jackfruit.on('downloads:event', (payload) => {
      const d = payload as {
        id: string
        filename: string
        state: string
        received: number
        total: number
        path?: string
        url: string
      }
      setDownloads((prev) => {
        const next = prev.filter((x) => x.id !== d.id)
        next.unshift(d)
        return next.slice(0, 6)
      })
    })
    const offPw = window.jackfruit.on('passwords:offer', (payload) => {
      raiseChromeOverlay()
      setPwOffer(payload as { kind: 'fill' | 'save'; url: string; username?: string; entries?: Array<{ id: string; username: string }> })
    })
    return () => {
      offFind()
      offBm()
      offMenu()
      offFound()
      offDl()
      offPw()
    }
  }, [])

  useEffect(() => {
    if (active && document.activeElement !== inputRef.current) {
      setDraft(omniboxFocused ? active.url : prettyUrl(active.url))
    }
  }, [active?.url, active?.id, omniboxFocused])

  useEffect(() => {
    if (!bookmarkOpen) return
    void window.jackfruit.bookmarks.folders().then((rows) => {
      if (Array.isArray(rows)) setBookmarkFolders(rows as string[])
    })
  }, [bookmarkOpen])

  useEffect(() => {
    if (!active?.url) {
      setBookmarked(false)
      return
    }
    void window.jackfruit.bookmarks.list().then((rows) => {
      const list = rows as Array<{ url: string }>
      setBookmarked(list.some((b) => b.url === active.url))
    })
  }, [active?.url])

  useEffect(() => {
    if (!omniboxFocused) {
      setSuggestions({ bookmarks: [], visits: [] })
      return
    }
    const q = draft.trim()
    const t = setTimeout(() => {
      void window.jackfruit.visits.suggest(q).then((payload) => {
        const p = payload as typeof suggestions
        setSuggestions({ bookmarks: p.bookmarks || [], visits: p.visits || [] })
      })
    }, 80)
    return () => clearTimeout(t)
  }, [draft, omniboxFocused])

  useEffect(() => {
    document.documentElement.dataset.chromeOverlay = chromeOverlay ? '1' : ''
    void window.jackfruit.layout.setChromeOverlay(chromeOverlay)
  }, [chromeOverlay])

  useEffect(() => {
    return () => {
      document.documentElement.dataset.chromeOverlay = ''
      void window.jackfruit.layout.setChromeOverlay(false)
    }
  }, [])

  const dismissOverlays = (): void => {
    setShieldsOpen(false)
    setBookmarkOpen(false)
    setFindOpen((open) => {
      if (open) void window.jackfruit.tabs.stopFindInPage()
      return false
    })
    setPwOffer(null)
    inputRef.current?.blur()
  }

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
    <div
      className="relative flex h-full flex-col overflow-hidden text-[var(--text)]"
      style={{ background: chromeOverlay ? 'transparent' : chromeBg }}
    >
      {chromeOverlay ? (
        <button
          type="button"
          aria-label="Dismiss menu"
          className="fixed inset-x-0 bottom-0 top-[92px] z-40 bg-black/40"
          onClick={dismissOverlays}
        />
      ) : null}
      <div className="relative z-50 shrink-0 overflow-visible" style={{ background: chromeBg }}>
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
                onContextMenu={(e) => {
                  e.preventDefault()
                  void window.jackfruit.tabs.tabMenu(tab.id)
                }}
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
                  {tab.pinned ? '📌 ' : ''}
                  {tab.muted ? '🔇 ' : ''}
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
            <button
              type="button"
              title={bookmarked ? 'Edit bookmark' : 'Bookmark this page'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!bookmarkOpen) raiseChromeOverlay()
                setBookmarkOpen((v) => !v)
              }}
              className={`text-[14px] ${bookmarked ? 'text-[var(--flesh)]' : 'text-[var(--muted)]'}`}
            >
              {bookmarked ? '★' : '☆'}
            </button>
          </div>
        </form>
        <div className="relative shrink-0">
          <button
            type="button"
            aria-label="Shields"
            onClick={() => {
              if (!shieldsOpen) raiseChromeOverlay()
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
            onClearCookies={() => {
              void window.jackfruit.privacy.clearSiteCookies()
              setShieldsOpen(false)
            }}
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
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className={`min-w-0 flex-1 ${agentDriving ? 'bg-[var(--flesh)] shadow-[inset_0_0_28px_rgba(200,224,74,0.55)]' : ''}`} />
        <JackDrawer
          open={companionOpen}
          width={companionWidth}
          mascot={mascot}
          mood={mood}
          onAskingChange={setAsking}
          onWidthChange={(w) => setCompanionWidth(Math.min(720, Math.max(300, Math.round(w))))}
        />
      </div>

      {findOpen ? (
        <div className="absolute right-4 top-[96px] z-[90] flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2 shadow-xl">
          <input
            ref={findRef}
            value={findQuery}
            onChange={(e) => {
              setFindQuery(e.target.value)
              void window.jackfruit.tabs.findInPage(e.target.value, { findNext: false })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void window.jackfruit.tabs.findInPage(findQuery, { findNext: true, forward: !e.shiftKey })
              }
              if (e.key === 'Escape') {
                void window.jackfruit.tabs.stopFindInPage()
                setFindOpen(false)
              }
            }}
            placeholder="Find in page"
            className="w-48 bg-transparent text-[12px] outline-none"
          />
          <span className="text-[10px] tabular-nums text-[var(--muted)]">{findCount}</span>
          <button
            type="button"
            className="text-[12px] text-[var(--muted)]"
            onClick={() => void window.jackfruit.tabs.findInPage(findQuery, { findNext: true, forward: false })}
          >
            ↑
          </button>
          <button
            type="button"
            className="text-[12px] text-[var(--muted)]"
            onClick={() => void window.jackfruit.tabs.findInPage(findQuery, { findNext: true, forward: true })}
          >
            ↓
          </button>
          <button
            type="button"
            className="text-[12px] text-[var(--muted)]"
            onClick={() => {
              void window.jackfruit.tabs.stopFindInPage()
              setFindOpen(false)
            }}
          >
            ×
          </button>
        </div>
      ) : null}

      {bookmarkOpen ? (
        <div className="absolute right-20 top-[96px] z-[90] w-72 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3 shadow-xl">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Bookmark</div>
          <p className="mt-1 truncate text-[12px] text-[var(--text)]">{active?.title || 'This page'}</p>
          <input
            value={bookmarkFolder}
            onChange={(e) => setBookmarkFolder(e.target.value)}
            placeholder="Folder"
            list="jackfruit-bookmark-folders"
            className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--bark)] px-2 py-1.5 text-[12px] outline-none"
          />
          <datalist id="jackfruit-bookmark-folders">
            {bookmarkFolders.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <div className="mt-2 flex justify-end gap-2">
            {bookmarked ? (
              <button
                type="button"
                className="rounded-full px-3 py-1 text-[11px] text-[var(--muted)]"
                onClick={() => {
                  void window.jackfruit.bookmarks.toggle({ title: active?.title || '', url: active?.url || '' })
                  setBookmarked(false)
                  setBookmarkOpen(false)
                }}
              >
                Remove
              </button>
            ) : null}
            <button
              type="button"
              className="rounded-full bg-[var(--flesh)] px-3 py-1 text-[11px] font-semibold text-[var(--ink)]"
              onClick={() => {
                void window.jackfruit.bookmarks.add({
                  title: active?.title || active?.url || '',
                  url: active?.url || '',
                  folder: bookmarkFolder
                })
                setBookmarked(true)
                setBookmarkOpen(false)
              }}
            >
              Save
            </button>
          </div>
        </div>
      ) : null}

      {omniboxFocused && (suggestions.bookmarks.length || suggestions.visits.length) ? (
        <div className="absolute left-[140px] right-[180px] top-[92px] z-[90] max-h-72 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] py-1 shadow-xl">
          {suggestions.bookmarks.map((b) => (
            <button
              key={b.id}
              type="button"
              className="flex w-full flex-col px-3 py-2 text-left hover:bg-[var(--bark-3)]"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                void window.jackfruit.tabs.navigate(b.url)
                setOmniboxFocused(false)
              }}
            >
              <span className="text-[12px] text-[var(--text)]">★ {b.title}</span>
              <span className="text-[10px] text-[var(--muted)]">{b.folder} · {b.url}</span>
            </button>
          ))}
          {suggestions.visits.map((v) => (
            <button
              key={v.id}
              type="button"
              className="flex w-full flex-col px-3 py-2 text-left hover:bg-[var(--bark-3)]"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                void window.jackfruit.tabs.navigate(v.url)
                setOmniboxFocused(false)
              }}
            >
              <span className="text-[12px] text-[var(--text)]">{v.title}</span>
              <span className="text-[10px] text-[var(--muted)]">{v.url}</span>
            </button>
          ))}
        </div>
      ) : null}

      {downloads.length ? (
        <div className="absolute inset-x-3 bottom-3 z-40 flex flex-col gap-1">
          {downloads.map((d) => (
            <div
              key={d.id}
              className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2 text-[12px]"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{d.filename}</div>
                <div className="text-[10px] text-[var(--muted)]">
                  {d.state}
                  {d.total ? ` · ${Math.min(100, Math.round((d.received / d.total) * 100))}%` : ''}
                </div>
              </div>
              {d.path ? (
                <button
                  type="button"
                  className="rounded-full px-2 py-1 text-[11px] text-[var(--flesh)]"
                  onClick={() => void window.jackfruit.downloads.show(d.path!)}
                >
                  Show
                </button>
              ) : null}
              {d.state === 'progressing' ? (
                <button
                  type="button"
                  className="rounded-full px-2 py-1 text-[11px]"
                  onClick={() => void window.jackfruit.downloads.pause(d.id)}
                >
                  Pause
                </button>
              ) : null}
              {d.state === 'interrupted' || d.state === 'cancelled' ? (
                <button
                  type="button"
                  className="rounded-full px-2 py-1 text-[11px]"
                  onClick={() => void window.jackfruit.downloads.retry(d.url)}
                >
                  Retry
                </button>
              ) : null}
              <button type="button" className="text-[11px] text-[var(--muted)]" onClick={() => setDownloads((p) => p.filter((x) => x.id !== d.id))}>
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {pwOffer ? (
        <div className="absolute bottom-4 left-1/2 z-[90] w-[min(420px,90%)] -translate-x-1/2 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3 shadow-xl">
          <div className="text-[12px] font-medium">
            {pwOffer.kind === 'fill' ? 'Fill a saved password?' : 'Save this password locally?'}
          </div>
          <p className="mt-0.5 text-[10px] text-[var(--muted)]">Passwords stay on this device (OS keychain).</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pwOffer.kind === 'fill'
              ? (pwOffer.entries || []).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className="rounded-full bg-[var(--flesh)] px-3 py-1 text-[11px] font-semibold text-[var(--ink)]"
                    onClick={() => {
                      void window.jackfruit.passwords.fill(e.id)
                      setPwOffer(null)
                    }}
                  >
                    Fill {e.username || 'account'}
                  </button>
                ))
              : (
                  <button
                    type="button"
                    className="rounded-full bg-[var(--flesh)] px-3 py-1 text-[11px] font-semibold text-[var(--ink)]"
                    onClick={() => {
                      void window.jackfruit.passwords.capture().then(() => setPwOffer(null))
                    }}
                  >
                    Save password
                  </button>
                )}
            <button type="button" className="rounded-full px-3 py-1 text-[11px] text-[var(--muted)]" onClick={() => setPwOffer(null)}>
              Not now
            </button>
          </div>
        </div>
      ) : null}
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
