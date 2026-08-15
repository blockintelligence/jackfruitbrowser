import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SettingsPanel, type ConnectionState, type HistoryItem } from '@jackfruit/companion-ui'
import '../styles.css'
import { bindTheme } from '../theme'

type Section =
  | 'general'
  | 'jack'
  | 'automation'
  | 'history'
  | 'bookmarks'
  | 'visits'
  | 'passwords'
  | 'downloads'
  | 'routines'
  | 'privacy'
  | 'import'
  | 'extensions'
  | 'about'

interface BrainSettings {
  kind: 'cursor-acp' | 'openai-compatible'
  openaiBaseUrl: string
  openaiApiKey: string
  openaiModel: string
  acpBinary: string
}

interface CompanionSnapshot {
  connection?: ConnectionState
  settings?: Partial<BrainSettings>
  history?: HistoryItem[]
  conversationId?: string
}

function SettingsApp() {
  const [section, setSection] = useState<Section>('general')
  const [zoom, setZoom] = useState(1)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [conversationId, setConversationId] = useState<string>()
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [visits, setVisits] = useState<Array<{ id: string; url: string; title: string; visitedAt: number }>>([])
  const [visitQuery, setVisitQuery] = useState('')
  const [bookmarks, setBookmarks] = useState<Array<{ id: string; title: string; url: string; folder: string }>>([])
  const [passwords, setPasswords] = useState<Array<{ id: string; origin: string; username: string }>>([])
  const [downloadRows, setDownloadRows] = useState<
    Array<{ id: string; filename: string; url: string; state: string; path?: string; received: number; total: number }>
  >([])
  const [routines, setRoutines] = useState<
    Array<{ id: string; name: string; url: string; enabled: boolean; intervalMs: number }>
  >([])
  const [searchEngine, setSearchEngine] = useState<'google' | 'ddg' | 'bing' | 'custom'>('google')
  const [searchCustom, setSearchCustom] = useState('')
  const [automationDefault, setAutomationDefault] = useState<'permissioned' | 'complete'>('permissioned')
  const [linkedinOutbound, setLinkedinOutbound] = useState<'prompt' | 'deny'>('prompt')
  const [updateNote, setUpdateNote] = useState('')
  const [importResult, setImportResult] = useState<string>('')
  const [extensions, setExtensions] = useState<Array<{ id: string; name: string; path: string }>>([])
  const [connection, setConnection] = useState<ConnectionState>({
    kind: 'cursor-acp',
    installed: false,
    loggedIn: false,
    connected: false,
    binary: null,
    message: 'Loading…',
    installUnix: 'curl https://cursor.com/install -fsS | bash',
    installWindows: "irm 'https://cursor.com/install?win32=true' | iex"
  })
  const [brain, setBrain] = useState<BrainSettings>({
    kind: 'cursor-acp',
    openaiBaseUrl: 'http://127.0.0.1:11434/v1',
    openaiApiKey: '',
    openaiModel: 'llama3.2',
    acpBinary: ''
  })
  const [shields, setShields] = useState<{
    mode: 'standard' | 'aggressive'
    enabled: boolean
    stats: { blocked: number; ads: number; trackers: number }
  }>({ mode: 'standard', enabled: true, stats: { blocked: 0, ads: 0, trackers: 0 } })

  const refresh = async (): Promise<void> => {
    const [z, hist, sh, snap, sett, vis, exts, bms, pws, dls, rts] = await Promise.all([
      window.jackfruit.zoom.get(),
      window.jackfruit.history.list(),
      window.jackfruit.shields.get(),
      window.jackfruit.companion.refresh(),
      window.jackfruit.settings.get(),
      window.jackfruit.visits.list(),
      window.jackfruit.extensions.list(),
      window.jackfruit.bookmarks.list(),
      window.jackfruit.passwords.list(),
      window.jackfruit.downloads.list(),
      window.jackfruit.routines.list()
    ])
    if (typeof z === 'number') setZoom(z)
    if (Array.isArray(hist)) {
      setHistory(
        (hist as Array<{ id: string; title: string; updatedAt: number; messages?: Array<{ role: string; content: string }> }>).map(
          (h) => ({
            id: h.id,
            title: h.title,
            updatedAt: h.updatedAt,
            preview: h.messages?.find((m) => m.role === 'user')?.content?.slice(0, 100)
          })
        )
      )
    }
    if (sh && typeof sh === 'object') {
      const s = sh as {
        mode?: 'standard' | 'aggressive'
        enabled?: boolean
        stats?: { blocked: number; ads: number; trackers: number }
      }
      setShields((prev) => ({
        mode: s.mode || prev.mode,
        enabled: typeof s.enabled === 'boolean' ? s.enabled : prev.enabled,
        stats: s.stats || prev.stats
      }))
    }
    const state = snap as CompanionSnapshot | null
    if (state?.connection) setConnection(state.connection)
    if (state?.settings) {
      setBrain((b) => ({
        kind: state.settings?.kind || b.kind,
        openaiBaseUrl: state.settings?.openaiBaseUrl || b.openaiBaseUrl,
        openaiApiKey: state.settings?.openaiApiKey || b.openaiApiKey,
        openaiModel: state.settings?.openaiModel || b.openaiModel,
        acpBinary: state.settings?.acpBinary || b.acpBinary
      }))
    }
    if (state?.history) setHistory(state.history)
    if (state?.conversationId) setConversationId(state.conversationId)
    if (Array.isArray(vis)) setVisits(vis as typeof visits)
    if (Array.isArray(exts)) setExtensions(exts as typeof extensions)
    if (Array.isArray(bms)) setBookmarks(bms as typeof bookmarks)
    if (Array.isArray(pws)) setPasswords(pws as typeof passwords)
    if (Array.isArray(dls)) setDownloadRows(dls as typeof downloadRows)
    if (Array.isArray(rts)) setRoutines(rts as typeof routines)
    if (sett && typeof sett === 'object') {
      const s = sett as {
        theme?: string
        searchEngine?: typeof searchEngine
        searchEngineCustom?: string
        automationDefault?: 'permissioned' | 'complete'
        automationHosts?: Record<string, { mode?: 'permissioned' | 'complete'; outbound?: 'prompt' | 'deny' }>
      }
      setTheme(s.theme === 'light' ? 'light' : 'dark')
      if (s.searchEngine) setSearchEngine(s.searchEngine)
      if (typeof s.searchEngineCustom === 'string') setSearchCustom(s.searchEngineCustom)
      if (s.automationDefault === 'complete' || s.automationDefault === 'permissioned') {
        setAutomationDefault(s.automationDefault)
      }
      const li = s.automationHosts?.['linkedin.com'] || s.automationHosts?.['www.linkedin.com']
      if (li?.outbound) setLinkedinOutbound(li.outbound)
    }
  }

  useEffect(() => {
    const offZoom = window.jackfruit.on('zoom:updated', (z) => {
      if (typeof z === 'number') setZoom(z)
    })
    const offState = window.jackfruit.on('companion:state', (payload) => {
      const p = payload as CompanionSnapshot & {
        zoomFactor?: number
        shields?: { mode?: 'standard' | 'aggressive'; enabled?: boolean; stats?: typeof shields.stats }
      }
      if (p.connection) setConnection(p.connection)
      if (p.settings) {
        setBrain((b) => ({
          kind: p.settings?.kind || b.kind,
          openaiBaseUrl: p.settings?.openaiBaseUrl || b.openaiBaseUrl,
          openaiApiKey: p.settings?.openaiApiKey || b.openaiApiKey,
          openaiModel: p.settings?.openaiModel || b.openaiModel,
          acpBinary: p.settings?.acpBinary || b.acpBinary
        }))
      }
      if (p.history) setHistory(p.history)
      if (p.conversationId) setConversationId(p.conversationId)
      if (typeof p.zoomFactor === 'number') setZoom(p.zoomFactor)
      if (p.shields) {
        setShields((s) => ({
          mode: p.shields?.mode || s.mode,
          enabled: typeof p.shields?.enabled === 'boolean' ? p.shields.enabled : s.enabled,
          stats: p.shields?.stats || s.stats
        }))
      }
    })
    void refresh()
    const requested = new URLSearchParams(location.search).get('section') as Section | null
    if (requested) setSection(requested)
    const offTheme = bindTheme()
    return () => {
      offZoom()
      offState()
      offTheme()
    }
  }, [])

  const nav = useMemo(
    () =>
      [
        { id: 'general' as const, label: 'General' },
        { id: 'jack' as const, label: 'Jack' },
        { id: 'automation' as const, label: 'Automation' },
        { id: 'history' as const, label: 'Chats' },
        { id: 'bookmarks' as const, label: 'Bookmarks' },
        { id: 'visits' as const, label: 'Visits' },
        { id: 'passwords' as const, label: 'Passwords' },
        { id: 'downloads' as const, label: 'Downloads' },
        { id: 'routines' as const, label: 'Routines' },
        { id: 'privacy' as const, label: 'Privacy' },
        { id: 'import' as const, label: 'Import' },
        { id: 'extensions' as const, label: 'Extensions' },
        { id: 'about' as const, label: 'About' }
      ] as const,
    []
  )

  return (
    <div className="flex h-full bg-[var(--bark)] text-[var(--text)]">
      <aside className="flex w-[220px] shrink-0 flex-col border-r border-[var(--line)] bg-[var(--bark-2)] px-3 py-6">
        <div className="px-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Settings</div>
        <nav className="mt-4 space-y-1">
          {nav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`w-full rounded-xl px-3 py-2 text-left text-[13px] ${
                section === item.id
                  ? 'bg-[var(--bark-3)] font-medium text-[var(--text)]'
                  : 'text-[var(--muted)] hover:bg-[var(--bark)] hover:text-[var(--text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto px-8 py-8">
        {section === 'general' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">General</h1>
            <p className="text-[13px] text-[var(--muted)]">Page zoom applies to every tab in this window.</p>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-4">
              <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Zoom</div>
              <div className="mt-3 flex items-center gap-3">
                <button
                  type="button"
                  className="h-9 w-9 rounded-full bg-[var(--bark-3)] text-[16px] ring-1 ring-[var(--line)]"
                  onClick={() => void window.jackfruit.zoom.out()}
                >
                  −
                </button>
                <div className="min-w-[72px] text-center text-[18px] font-semibold tabular-nums">
                  {Math.round(zoom * 100)}%
                </div>
                <button
                  type="button"
                  className="h-9 w-9 rounded-full bg-[var(--bark-3)] text-[16px] ring-1 ring-[var(--line)]"
                  onClick={() => void window.jackfruit.zoom.in()}
                >
                  +
                </button>
                <button
                  type="button"
                  className="ml-2 rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
                  onClick={() => void window.jackfruit.zoom.reset()}
                >
                  Reset
                </button>
              </div>
              <p className="mt-3 text-[11px] text-[var(--muted)]">Shortcuts: ⌘+ / ⌘− / ⌘0</p>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-4">
              <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Theme</div>
              <p className="mt-1 text-[12px] text-[var(--muted)]">Dark bark is the default. Light uses paper and ink on the same tokens.</p>
              <div className="mt-3 flex gap-2">
                {(['dark', 'light'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTheme(t)
                      void window.jackfruit.settings.patch({ theme: t })
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] capitalize ${
                      theme === t
                        ? 'bg-[var(--flesh)] font-semibold text-[var(--ink)]'
                        : 'bg-[var(--bark-3)] text-[var(--muted)] ring-1 ring-[var(--line)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-4">
              <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Search engine</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {(['google', 'ddg', 'bing', 'custom'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setSearchEngine(id)
                      void window.jackfruit.settings.patch({ searchEngine: id })
                    }}
                    className={`rounded-full px-3 py-1.5 text-[12px] capitalize ${
                      searchEngine === id
                        ? 'bg-[var(--flesh)] font-semibold text-[var(--ink)]'
                        : 'bg-[var(--bark-3)] text-[var(--muted)] ring-1 ring-[var(--line)]'
                    }`}
                  >
                    {id === 'ddg' ? 'DuckDuckGo' : id}
                  </button>
                ))}
              </div>
              {searchEngine === 'custom' ? (
                <input
                  value={searchCustom}
                  onChange={(e) => setSearchCustom(e.target.value)}
                  onBlur={() => void window.jackfruit.settings.patch({ searchEngineCustom: searchCustom })}
                  placeholder="https://example.com/search?q=%s"
                  className="mt-3 w-full rounded-xl border border-[var(--line)] bg-[var(--bark)] px-3 py-2 text-[12px] outline-none"
                />
              ) : null}
            </div>
            <button
              type="button"
              className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
              onClick={() => void window.jackfruit.app.setDefaultBrowser()}
            >
              Set as default browser
            </button>
          </section>
        ) : null}

        {section === 'jack' ? (
          <section className="mx-auto max-w-xl">
            <h1 className="mb-4 text-2xl font-semibold tracking-tight">Jack</h1>
            <div className="overflow-hidden rounded-2xl border border-[var(--line)]">
              <SettingsPanel
                connection={connection}
                settings={brain}
                onConnect={() => void window.jackfruit.companion.connect()}
                onSaveSettings={(next) => void window.jackfruit.settings.set(next)}
                onCopyMcp={() => {
                  void window.jackfruit.mcp.config().then((cfg) => {
                    if (typeof cfg === 'string') void navigator.clipboard.writeText(cfg)
                  })
                }}
              />
            </div>
          </section>
        ) : null}

        {section === 'automation' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Automation</h1>
              <p className="mt-1 text-[13px] text-[var(--muted)]">
                Per-run Complete vs Permissioned in Jack. Site rules below always apply. Sends, Connect, and payments stay gated.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-4">
              <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                Default for new Agent runs
              </div>
              <div className="mt-3 flex gap-2">
                {(['permissioned', 'complete'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setAutomationDefault(id)
                      void window.jackfruit.settings.patch({ automationDefault: id })
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] capitalize ${
                      automationDefault === id
                        ? 'bg-[var(--flesh)] font-semibold text-[var(--ink)]'
                        : 'bg-[var(--bark-3)] text-[var(--muted)] ring-1 ring-[var(--line)]'
                    }`}
                  >
                    {id}
                  </button>
                ))}
              </div>
              <p className="mt-3 text-[12px] leading-relaxed text-[var(--muted)]">
                Permissioned asks before risky clicks. Complete may read, scroll, and click filters on the live tab. Neither mode silent-sends or pays.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-4">
              <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                linkedin.com
              </div>
              <p className="mt-1 text-[12px] text-[var(--muted)]">
                Connect, Follow, Message, and InMail
              </p>
              <div className="mt-3 flex gap-2">
                {(['prompt', 'deny'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setLinkedinOutbound(id)
                      void window.jackfruit.settings.patch({
                        automationHosts: {
                          'linkedin.com': { outbound: id },
                          'www.linkedin.com': { outbound: id }
                        }
                      })
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] capitalize ${
                      linkedinOutbound === id
                        ? 'bg-[var(--flesh)] font-semibold text-[var(--ink)]'
                        : 'bg-[var(--bark-3)] text-[var(--muted)] ring-1 ring-[var(--line)]'
                    }`}
                  >
                    {id === 'prompt' ? 'Always ask' : 'Never'}
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {section === 'history' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">History</h1>
                <p className="mt-1 text-[13px] text-[var(--muted)]">Chats with Jack stay on this device.</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
                  onClick={() => {
                    void window.jackfruit.history.new()
                    void window.jackfruit.layout.setCompanionOpen(true)
                  }}
                >
                  New chat
                </button>
                <button
                  type="button"
                  className="rounded-full px-3.5 py-1.5 text-[12px] text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--text)]"
                  onClick={() => {
                    if (confirm('Clear all saved chats on this device?')) void window.jackfruit.history.clear()
                  }}
                >
                  Clear all
                </button>
              </div>
            </div>
            <div className="space-y-1 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-2">
              {!history.length ? (
                <p className="px-3 py-10 text-center text-[13px] text-[var(--muted)]">No chats yet.</p>
              ) : (
                history.map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2.5 ${
                      item.id === conversationId ? 'bg-[var(--bark-3)]' : 'hover:bg-[var(--bark)]'
                    }`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => {
                        void window.jackfruit.history.open(item.id)
                        void window.jackfruit.layout.setCompanionOpen(true)
                      }}
                    >
                      <div className="truncate text-[14px] font-medium">{item.title || 'Untitled'}</div>
                      <div className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                        {new Date(item.updatedAt).toLocaleString()}
                        {item.preview ? ` · ${item.preview}` : ''}
                      </div>
                    </button>
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
                      onClick={() => void window.jackfruit.history.delete(item.id)}
                    >
                      Delete
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}

        {section === 'bookmarks' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Bookmarks</h1>
            <input
              placeholder="Search bookmarks"
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2 text-[13px] outline-none"
              onChange={(e) => {
                const q = e.target.value.toLowerCase()
                void window.jackfruit.bookmarks.list().then((rows) => {
                  const list = rows as typeof bookmarks
                  setBookmarks(
                    q
                      ? list.filter(
                          (b) =>
                            b.title.toLowerCase().includes(q) ||
                            b.url.toLowerCase().includes(q) ||
                            b.folder.toLowerCase().includes(q)
                        )
                      : list
                  )
                })
              }}
            />
            <div className="space-y-3">
              {Object.entries(
                bookmarks.reduce<Record<string, typeof bookmarks>>((acc, b) => {
                  const f = b.folder || 'Bookmarks'
                  ;(acc[f] ||= []).push(b)
                  return acc
                }, {})
              ).map(([folder, rows]) => (
                <div key={folder} className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-2">
                  <div className="flex items-center justify-between px-2 py-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{folder}</div>
                    <button
                      type="button"
                      className="text-[11px] text-[var(--muted)]"
                      onClick={() => {
                        const to = window.prompt('Rename folder', folder)
                        if (to?.trim()) void window.jackfruit.bookmarks.renameFolder(folder, to.trim()).then(() => void refresh())
                      }}
                    >
                      Rename
                    </button>
                  </div>
                  {rows.map((b) => (
                    <div key={b.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[var(--bark)]">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => void window.jackfruit.tabs.create(b.url)}
                      >
                        <div className="truncate text-[13px]">{b.title}</div>
                        <div className="truncate text-[11px] text-[var(--muted)]">{b.url}</div>
                      </button>
                      <button
                        type="button"
                        className="text-[11px] text-[var(--muted)]"
                        onClick={() => void window.jackfruit.bookmarks.remove(b.id).then(() => void refresh())}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {section === 'visits' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Visits</h1>
                <p className="mt-1 text-[13px] text-[var(--muted)]">Browsing history, separate from Jack chats. Private/Tor windows skip disk.</p>
              </div>
              <button
                type="button"
                className="rounded-full px-3.5 py-1.5 text-[12px] text-[var(--muted)] ring-1 ring-[var(--line)]"
                onClick={() => {
                  if (confirm('Clear visit history on this device?')) {
                    void window.jackfruit.visits.clear().then(() => setVisits([]))
                  }
                }}
              >
                Clear
              </button>
            </div>
            <input
              value={visitQuery}
              onChange={(e) => {
                const q = e.target.value
                setVisitQuery(q)
                void window.jackfruit.visits.list(q).then((rows) => {
                  if (Array.isArray(rows)) setVisits(rows as typeof visits)
                })
              }}
              placeholder="Search visits"
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--bark-2)] px-3 py-2 text-[13px] outline-none"
            />
            <div className="space-y-1 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-2">
              {!visits.length ? (
                <p className="px-3 py-10 text-center text-[13px] text-[var(--muted)]">No visits yet.</p>
              ) : (
                groupVisits(visits).map((group) => (
                  <div key={group.label}>
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                      {group.label}
                    </div>
                    {group.rows.map((item) => (
                      <div key={item.id} className="flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-[var(--bark)]">
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => void window.jackfruit.tabs.create(item.url)}
                        >
                          <div className="truncate text-[13px] font-medium">{item.title}</div>
                          <div className="truncate text-[11px] text-[var(--muted)]">
                            {new Date(item.visitedAt).toLocaleString()} · {item.url}
                          </div>
                        </button>
                        <button
                          type="button"
                          className="text-[11px] text-[var(--muted)]"
                          onClick={() => void window.jackfruit.visits.delete(item.id).then(() => void refresh())}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}

        {section === 'passwords' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Passwords</h1>
            <p className="text-[13px] text-[var(--muted)]">Stored on this device with OS encryption. Reveal copies to the clipboard.</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
                onClick={() => {
                  void window.jackfruit.passwords.generate().then((p) => {
                    if (typeof p === 'string') void navigator.clipboard.writeText(p)
                  })
                }}
              >
                Generate password
              </button>
              <button
                type="button"
                className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
                onClick={() => void window.jackfruit.passwords.importCsv().then(() => void refresh())}
              >
                Import CSV
              </button>
            </div>
            <div className="space-y-1 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-2">
              {passwords.map((row) => (
                <div key={row.id} className="flex items-center gap-2 rounded-xl px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{row.origin}</div>
                    <div className="truncate text-[11px] text-[var(--muted)]">{row.username}</div>
                  </div>
                  <button
                    type="button"
                    className="text-[11px] text-[var(--flesh)]"
                    onClick={() => void window.jackfruit.passwords.reveal(row.id)}
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    className="text-[11px] text-[var(--muted)]"
                    onClick={() => void window.jackfruit.passwords.remove(row.id).then(() => void refresh())}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {section === 'downloads' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-semibold tracking-tight">Downloads</h1>
              <button
                type="button"
                className="text-[12px] text-[var(--muted)]"
                onClick={() => void window.jackfruit.downloads.clear().then(() => void refresh())}
              >
                Clear list
              </button>
            </div>
            <div className="space-y-1 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-2">
              {downloadRows.map((d) => (
                <div key={d.id} className="flex items-center gap-2 rounded-xl px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{d.filename}</div>
                    <div className="text-[11px] text-[var(--muted)]">{d.state}</div>
                  </div>
                  {d.path ? (
                    <button type="button" className="text-[11px] text-[var(--flesh)]" onClick={() => void window.jackfruit.downloads.show(d.path!)}>
                      Show
                    </button>
                  ) : null}
                  <button type="button" className="text-[11px]" onClick={() => void window.jackfruit.downloads.retry(d.url)}>
                    Retry
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {section === 'routines' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Routines</h1>
            <p className="text-[13px] text-[var(--muted)]">Page-watch alerts when a URL you live in Jackfruit changes.</p>
            <div className="space-y-1 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-2">
              {routines.map((r) => (
                <div key={r.id} className="flex items-center gap-2 rounded-xl px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{r.name}</div>
                    <div className="truncate text-[11px] text-[var(--muted)]">{r.url}</div>
                  </div>
                  <button
                    type="button"
                    className="text-[11px]"
                    onClick={() =>
                      void window.jackfruit.routines.save({ ...r, enabled: !r.enabled }).then(() => void refresh())
                    }
                  >
                    {r.enabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    className="text-[11px] text-[var(--muted)]"
                    onClick={() => void window.jackfruit.routines.delete(r.id).then(() => void refresh())}
                  >
                    Delete
                  </button>
                </div>
              ))}
              {!routines.length ? <p className="px-3 py-8 text-center text-[13px] text-[var(--muted)]">No page-watch routines yet.</p> : null}
            </div>
          </section>
        ) : null}

        {section === 'import' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Import</h1>
            <p className="text-[13px] text-[var(--muted)]">
              Bring bookmarks from Chrome/Edge JSON or Firefox HTML. History uses sqlite3 if Chrome is closed. Chrome cookies stay encrypted - sign in here, or import Netscape cookies.txt. Password CSV is separate.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
                onClick={() => {
                  void window.jackfruit.import.browsers().then((r) => {
                    const res = r as { bookmarks?: number; visits?: number; cookies?: number; warnings?: string[] }
                    setImportResult(
                      `Imported ${res.bookmarks || 0} bookmarks, ${res.visits || 0} visits, ${res.cookies || 0} cookies. ${(res.warnings || []).join(' ')}`
                    )
                    void refresh()
                  })
                }}
              >
                Import from Chrome / Edge
              </button>
              <button
                type="button"
                className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
                onClick={() => {
                  void window.jackfruit.import.file().then((r) => {
                    const res = r as { bookmarks?: number; warnings?: string[] }
                    setImportResult(`File: ${res.bookmarks || 0} bookmarks. ${(res.warnings || []).join(' ')}`)
                    void refresh()
                  })
                }}
              >
                Import HTML / JSON file
              </button>
              <button
                type="button"
                className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
                onClick={() => {
                  void window.jackfruit.import.cookiesTxt().then((r) => {
                    const res = r as { cookies?: number; warnings?: string[] }
                    setImportResult(`Cookies.txt: ${res.cookies || 0}. ${(res.warnings || []).join(' ')}`)
                  })
                }}
              >
                Import cookies.txt
              </button>
              <button
                type="button"
                className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
                onClick={() => {
                  void window.jackfruit.passwords.importCsv().then((n) => {
                    setImportResult(`Passwords imported: ${String(n)}`)
                    void refresh()
                  })
                }}
              >
                Import password CSV
              </button>
            </div>
            {importResult ? <p className="text-[12px] leading-relaxed text-[var(--muted)]">{importResult}</p> : null}
          </section>
        ) : null}

        {section === 'extensions' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Extensions</h1>
            <p className="text-[13px] text-[var(--muted)]">
              Load unpacked Chromium extensions on the persist session. Electron does not implement every Chrome API, so some extensions will fail. Import from a Chrome profile is best-effort.
            </p>
            <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
              onClick={() => {
                void window.jackfruit.extensions.load().then(() => void refresh())
              }}
            >
              Load unpacked
            </button>
            <button
              type="button"
              className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
              onClick={() => {
                void window.jackfruit.extensions.loadChrome().then(() => void refresh())
              }}
            >
              Load from Chrome profile
            </button>
            </div>
            <div className="space-y-1 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-2">
              {!extensions.length ? (
                <p className="px-3 py-8 text-center text-[13px] text-[var(--muted)]">No unpacked extensions loaded.</p>
              ) : (
                extensions.map((ext) => (
                  <div key={ext.id} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium">{ext.name}</div>
                      <div className="truncate text-[11px] text-[var(--muted)]">{ext.path}</div>
                    </div>
                    <button
                      type="button"
                      className="text-[12px] text-[var(--muted)]"
                      onClick={() => void window.jackfruit.extensions.unload(ext.id).then(() => void refresh())}
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}

        {section === 'privacy' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
            <p className="text-[13px] text-[var(--muted)]">
              Shields block ads and trackers before they download. Private and Tor windows never write history to disk.
            </p>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-medium">Shields</div>
                  <div className="text-[12px] text-[var(--muted)]">
                    {shields.stats.blocked} blocked · {shields.stats.ads} ads · {shields.stats.trackers} trackers
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void window.jackfruit.shields.set({ enabled: !shields.enabled })}
                  className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold ${
                    shields.enabled
                      ? 'bg-[var(--flesh)] text-[var(--ink)]'
                      : 'bg-[var(--bark-3)] text-[var(--muted)] ring-1 ring-[var(--line)]'
                  }`}
                >
                  {shields.enabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="mt-4 flex gap-2">
                {(['standard', 'aggressive'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => void window.jackfruit.shields.set({ mode })}
                    className={`rounded-full px-3 py-1.5 text-[12px] capitalize ${
                      shields.mode === mode
                        ? 'bg-[var(--bark-3)] text-[var(--text)] ring-1 ring-[var(--flesh)]/50'
                        : 'text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--text)]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-4 space-y-2">
              <div className="text-[14px] font-medium">Clear browsing data</div>
              <button
                type="button"
                className="rounded-full bg-[var(--bark)] px-3 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
                onClick={() => {
                  if (!confirm('Clear cache, cookies, visits, and downloads list? Passwords stay unless you check Settings → Passwords.')) return
                  void window.jackfruit.privacy.clear({ visits: true, cache: true, cookies: true, downloads: true })
                }}
              >
                Clear cache, cookies, visits
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
                onClick={() => void window.jackfruit.windows.newPrivate()}
              >
                New Private window
              </button>
              <button
                type="button"
                className="rounded-full bg-[var(--bark-2)] px-3.5 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
                onClick={() => void window.jackfruit.windows.newTor()}
              >
                New Tor window
              </button>
            </div>
          </section>
        ) : null}

        {section === 'about' ? (
          <section className="mx-auto max-w-xl space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">About</h1>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-5">
              <div className="flex items-center gap-3.5">
                <img
                  src={new URL('../assets/jackfruit-logo.svg', import.meta.url).href}
                  alt=""
                  width={56}
                  height={56}
                  className="shrink-0"
                />
                <div>
                  <div className="text-[18px] font-semibold">Jackfruit Browser</div>
                  <div className="mt-0.5 text-[12px] text-[var(--muted)]">v0.1.0</div>
                </div>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-[var(--muted)]">
                A private desktop browser with Jack - an agent companion powered by your Cursor subscription. Tabs sleep
                when idle. Shields stay on by default.
              </p>
              <p className="mt-4 text-[12px] text-[var(--muted)]">Web5 Nexus · Local-first · No cloud chat history</p>
              <button
                type="button"
                className="mt-3 rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
                onClick={() => {
                  void window.jackfruit.app.checkUpdates().then((r) => {
                    const p = r as { tag?: string; url?: string; error?: string }
                    if (p.error) setUpdateNote(p.error)
                    else {
                      setUpdateNote(p.tag ? `Latest: ${p.tag}` : 'No releases yet.')
                      if (p.url) void window.jackfruit.app.openUrl(p.url)
                    }
                  })
                }}
              >
                Check for updates
              </button>
              {updateNote ? <p className="mt-2 text-[12px] text-[var(--muted)]">{updateNote}</p> : null}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  )
}

function groupVisits(rows: Array<{ id: string; url: string; title: string; visitedAt: number }>) {
  const day = (n: number) => {
    const d = new Date(n)
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
  }
  const map = new Map<string, typeof rows>()
  for (const r of rows.slice(0, 250)) {
    const key = day(r.visitedAt)
    const list = map.get(key) || []
    list.push(r)
    map.set(key, list)
  }
  return [...map.entries()].map(([label, groupRows]) => ({ label, rows: groupRows }))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsApp />
  </StrictMode>
)
