import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SettingsPanel, type ConnectionState, type HistoryItem } from '@jackfruit/companion-ui'
import '../styles.css'

type Section = 'general' | 'jack' | 'history' | 'privacy' | 'about'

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
    const [z, hist, sh, snap] = await Promise.all([
      window.jackfruit.zoom.get(),
      window.jackfruit.history.list(),
      window.jackfruit.shields.get(),
      window.jackfruit.companion.refresh()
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
    return () => {
      offZoom()
      offState()
    }
  }, [])

  const nav = useMemo(
    () =>
      [
        { id: 'general' as const, label: 'General' },
        { id: 'jack' as const, label: 'Jack' },
        { id: 'history' as const, label: 'History' },
        { id: 'privacy' as const, label: 'Privacy' },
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
                A private desktop browser with Jack — an agent companion powered by your Cursor subscription. Tabs sleep
                when idle. Shields stay on by default.
              </p>
              <p className="mt-4 text-[12px] text-[var(--muted)]">Web5 Nexus · Local-first · No cloud chat history</p>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsApp />
  </StrictMode>
)
