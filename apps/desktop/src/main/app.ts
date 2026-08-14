import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { app, ipcMain, Menu, globalShortcut, dialog } from 'electron'
import {
  findCursorAgent,
  getAgentStatus,
  installInstructions,
  type AcpEvent
} from '@jackfruit/acp-host'
import { mcpConfigSnippet, startJackfruitHttpServer } from '@jackfruit/mcp-server'
import { MemoryStore } from '@jackfruit/memory'
import { createBrain, type BrainProvider } from '@jackfruit/providers'
import { ApprovalHub, ElectronBrowserBackend } from './backend.js'
import { attachDownloads } from './downloads.js'
import { loadSettings, saveSettings, type AppSettings } from './settings.js'
import { ShieldsEngine } from './shields.js'
import { applyTorProxy } from './tor.js'
import { browsingSession, ephemeralSession } from './tabs.js'
import { createShell, type Shell, type WindowKind } from './window.js'

const windows: Shell[] = []
const token = randomBytes(24).toString('hex')
let http:
  | Awaited<ReturnType<typeof startJackfruitHttpServer>>
  | null = null
let httpStarting: Promise<void> | null = null

function focused(): Shell {
  return windows.find((w) => w.window.isFocused()) ?? windows[windows.length - 1]
}

function broadcast(shell: Shell, channel: string, payload: unknown): void {
  if (!shell.chrome.webContents.isDestroyed()) {
    shell.chrome.webContents.send(channel, payload)
  }
}

function humanStatus(event: AcpEvent): string | null {
  if (event.type === 'tool') {
    const n = `${event.name || ''} ${event.detail || ''}`.toLowerCase()
    if (n.includes('snapshot') || n.includes('extract') || n.includes('skill')) return 'Reading the page…'
    if (n.includes('click') || n.includes('hover')) return 'Clicking…'
    if (n.includes('type') || n.includes('select')) return 'Typing…'
    if (n.includes('navigate') || n.includes('tab')) return 'Opening a page…'
    return 'Working…'
  }
  if (event.type === 'status') {
    const m = event.message
    if (/\/Users\/|\/home\/|C:\\|call-[a-f0-9]|MCP:|pending|in_progress/i.test(m)) return null
    return m.length > 120 ? null : m
  }
  return null
}

export async function boot(): Promise<void> {
  const settings = await loadSettings()
  settings.companionOpen = false
  const shields = new ShieldsEngine()
  shields.configure(settings.shields)

  const memory = MemoryStore.inUserData(app.getPath('userData'))
  await memory.load()

  const backendFor = (shell: Shell) => {
    const approvals = new ApprovalHub((channel, payload) => broadcast(shell, channel, payload))
    return { approvals, backend: new ElectronBrowserBackend(shell.tabs, approvals) }
  }

  async function ensureHttp(backend: ElectronBrowserBackend): Promise<NonNullable<typeof http>> {
    if (http) return http
    if (!httpStarting) {
      httpStarting = startJackfruitHttpServer({
        backend,
        token,
        host: '127.0.0.1',
        port: 18789
      }).then((s) => {
        http = s
      })
    }
    await httpStarting
    return http!
  }

  async function openWindow(kind: WindowKind): Promise<Shell> {
    if (kind === 'tor') {
      const up = await applyTorProxy(ephemeralSession('tor'))
      if (!up) {
        void dialog.showMessageBox({
          type: 'info',
          message: 'Tor is not running',
          detail:
            'Jackfruit uses a local SOCKS proxy at 127.0.0.1:9050. Start Tor (for example: brew install tor && tor) and try again.'
        })
        kind = 'private'
      }
    }

    const ses =
      kind === 'normal' ? browsingSession() : ephemeralSession(kind === 'tor' ? 'tor' : 'private')
    if (kind === 'tor') {
      const ok = await applyTorProxy(ses)
      if (!ok) {
        /* already messaged */
      }
    }

    await shields.attach(ses, app.getPath('userData'))
    await shields.setFingerprintPreload(ses, settings.shields.mode === 'aggressive')
    attachDownloads(ses, (payload) => {
      const sh = focused()
      if (sh) broadcast(sh, 'downloads:event', payload)
    })

    const shell = createShell(ses, kind)
    shell.layout.companionOpen = false
    shell.layout.relayout()
    windows.push(shell)

    const { approvals, backend } = backendFor(shell)
    let brain: BrainProvider | null = null
    let busy = false
    let mode: 'ask' | 'plan' | 'agent' = 'ask'
    let statusChip = ''
    const messages: Array<{
      id: string
      role: 'user' | 'assistant' | 'system' | 'tool'
      content: string
      streaming?: boolean
    }> = []

    const pushState = async (): Promise<void> => {
      const binary = await findCursorAgent(settings.brain.acpBinary || undefined)
      const status = await getAgentStatus(binary)
      const install = installInstructions()
      const page = shell.tabs.list().find((t) => t.active) ?? null
      broadcast(shell, 'companion:state', {
        messages,
        mode,
        busy,
        statusChip,
        page,
        tabs: shell.tabs.list(),
        companionOpen: shell.layout.companionOpen,
        settings: settings.brain,
        windowKind: shell.kind,
        shields: {
          mode: settings.shields.mode,
          enabled: page ? shields.hostEnabled(page.url) : true,
          stats: shields.getStats()
        },
        connection: {
          kind: settings.brain.kind,
          installed: status.installed,
          loggedIn: status.loggedIn,
          connected: Boolean(brain),
          binary: status.binary,
          message: status.loggedIn
            ? 'Signed in to Cursor'
            : status.installed
              ? 'Cursor CLI needs login'
              : 'Cursor CLI not found',
          mcpPort: http?.port,
          mcpConfig: http ? mcpConfigSnippet(http.port, token) : '',
          installUnix: install.unix,
          installWindows: install.windows
        }
      })
      broadcast(shell, 'tabs:updated', shell.tabs.list())
      broadcast(shell, 'layout:updated', { companionOpen: shell.layout.companionOpen, kind: shell.kind })
      broadcast(shell, 'shields:stats', shields.getStats())
    }

    const attachBrain = (provider: BrainProvider): void => {
      provider.onEvent((event: AcpEvent) => {
        if (event.type === 'chunk') {
          statusChip = ''
          const last = messages[messages.length - 1]
          if (last?.role === 'assistant' && last.streaming) last.content += event.text
          else messages.push({ id: randomId(), role: 'assistant', content: event.text, streaming: true })
        } else if (event.type === 'tool') {
          const chip = humanStatus(event)
          if (chip) statusChip = chip
        } else if (event.type === 'error') {
          const msg = event.message.replace(/\/Users\/[^\s]+|\/home\/[^\s]+|C:\\[^\s]+/g, 'Cursor CLI')
          messages.push({ id: randomId(), role: 'system', content: msg })
        } else if (event.type === 'done') {
          const last = messages[messages.length - 1]
          if (last) last.streaming = false
          busy = false
          statusChip = ''
          shell.tabs.detachDebugger()
          void memory.upsert({
            id: 'current',
            title: (messages.find((m) => m.role === 'user')?.content || 'Chat').slice(0, 80),
            messages: messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              createdAt: Date.now()
            })),
            updatedAt: Date.now()
          })
        } else if (event.type === 'permission') {
          broadcast(shell, 'acp:permission', event)
        } else if (event.type === 'ask_question') {
          broadcast(shell, 'acp:ask_question', event)
        } else if (event.type === 'create_plan') {
          broadcast(shell, 'acp:create_plan', event)
        } else if (event.type === 'status') {
          const chip = humanStatus(event)
          if (chip) statusChip = chip
        }
        void pushState()
      })
    }

    async function connectBrain(): Promise<void> {
      await brain?.disconnect()
      const binary = await findCursorAgent(settings.brain.acpBinary || undefined)
      const server = await ensureHttp(backend)
      const mcpStdio = {
        command: process.execPath,
        args: [join(__dirname, 'mcp-stdio.js')],
        env: [
          { name: 'ELECTRON_RUN_AS_NODE', value: '1' },
          { name: 'JACKFRUIT_RPC_URL', value: `http://127.0.0.1:${server.port}` },
          { name: 'JACKFRUIT_RPC_TOKEN', value: token }
        ]
      }
      brain = createBrain(
        { ...settings.brain, acpBinary: binary || settings.brain.acpBinary },
        { cwd: app.getPath('home'), backend, mcpStdio }
      )
      attachBrain(brain)
      try {
        await brain.connect()
      } catch (err) {
        messages.push({
          id: randomId(),
          role: 'system',
          content: 'Could not reach Cursor. You can connect an OpenAI-compatible model in Connect.'
        })
        if (settings.brain.kind !== 'openai-compatible') {
          brain = createBrain(
            { ...settings.brain, kind: 'openai-compatible' },
            { cwd: app.getPath('home'), backend, mcpStdio }
          )
          attachBrain(brain)
          await brain.connect()
        }
      }
      await pushState()
    }

    shell.tabs.on('updated', () => {
      broadcast(shell, 'tabs:updated', shell.tabs.list())
      void pushState()
    })

    shell.window.on('closed', async () => {
      shell.tabs.dispose()
      const i = windows.indexOf(shell)
      if (i >= 0) windows.splice(i, 1)
      await brain?.disconnect()
      if (!windows.length) await http?.close()
    })

    ;(shell as Shell & { _ctx: object })._ctx = {
      pushState,
      connectBrain,
      get brain() {
        return brain
      },
      setBrain: (b: BrainProvider | null) => {
        brain = b
      },
      get busy() {
        return busy
      },
      setBusy: (v: boolean) => {
        busy = v
      },
      get mode() {
        return mode
      },
      setMode: (m: typeof mode) => {
        mode = m
      },
      messages,
      backend,
      approvals,
      get statusChip() {
        return statusChip
      },
      setStatusChip: (s: string) => {
        statusChip = s
      }
    }

    shell.tabs.create()
    await pushState()
    return shell
  }

  type Ctx = {
    pushState: () => Promise<void>
    connectBrain: () => Promise<void>
    brain: BrainProvider | null
    setBrain: (b: BrainProvider | null) => void
    busy: boolean
    setBusy: (v: boolean) => void
    mode: 'ask' | 'plan' | 'agent'
    setMode: (m: 'ask' | 'plan' | 'agent') => void
    messages: Array<{ id: string; role: 'user' | 'assistant' | 'system' | 'tool'; content: string; streaming?: boolean }>
    backend: ElectronBrowserBackend
    approvals: ApprovalHub
    statusChip: string
    setStatusChip: (s: string) => void
  }

  const ctx = (): Ctx => (focused() as Shell & { _ctx: Ctx })._ctx

  ipcMain.handle('tabs:list', () => focused().tabs.list())
  ipcMain.handle('tabs:create', (_e, url?: string) => focused().tabs.create(url))
  ipcMain.handle('tabs:close', (_e, id: string) => focused().tabs.close(id))
  ipcMain.handle('tabs:select', (_e, id: string) => focused().tabs.select(id))
  ipcMain.handle('tabs:navigate', (_e, url: string) => focused().tabs.navigate(url))
  ipcMain.handle('tabs:back', () => focused().tabs.back())
  ipcMain.handle('tabs:forward', () => focused().tabs.forward())
  ipcMain.handle('tabs:reload', () => focused().tabs.reload())

  ipcMain.handle('layout:toggleCompanion', async () => {
    const shell = focused()
    const open = shell.layout.toggle()
    await ctx().pushState()
    return open
  })
  ipcMain.handle('layout:setCompanionOpen', async (_e, open: boolean) => {
    focused().layout.setOpen(open)
    await ctx().pushState()
  })

  ipcMain.handle('settings:get', () => settings)
  ipcMain.handle('settings:set', async (_e, next: AppSettings['brain']) => {
    settings.brain = { ...settings.brain, ...next }
    await saveSettings(settings)
    await ctx().pushState()
    return settings
  })

  ipcMain.handle('companion:state', async () => {
    await ctx().pushState()
    return true
  })
  ipcMain.handle('companion:connect', () => ctx().connectBrain())
  ipcMain.handle('companion:setMode', (_e, next: 'ask' | 'plan' | 'agent') => {
    const c = ctx()
    c.setMode(next)
    void c.brain?.setMode(next)
    void c.pushState()
  })
  ipcMain.handle('companion:cancel', async () => {
    const c = ctx()
    await c.brain?.cancel()
    c.setBusy(false)
    c.setStatusChip('')
    focused().tabs.detachDebugger()
    await c.pushState()
  })
  ipcMain.handle('companion:send', async (_e, text: string) => {
    if (!text.trim()) return
    const c = ctx()
    if (!c.brain) await c.connectBrain()
    c.messages.push({ id: randomId(), role: 'user', content: text })
    c.setBusy(true)
    await c.pushState()
    let pageContext = ''
    try {
      const page = await c.backend.getPageContext()
      pageContext = `URL: ${page.url}\nTitle: ${page.title}\n\n${page.snapshot}`
    } catch {
      pageContext = '(no page)'
    }
    await c.brain?.prompt({ text, mode: c.mode, pageContext })
  })
  ipcMain.handle('companion:skill', async (_e, skill: string) => {
    const prompts: Record<string, string> = {
      summarize: 'Summarize this page in a few short paragraphs.',
      extract: 'Extract the key structured data from this page (names, prices, links, tables).',
      translate: 'Translate the main content of this page into English. Keep names intact.',
      explain: 'Explain this page in plain language. Define jargon.'
    }
    const text = prompts[skill] || skill
    const c = ctx()
    if (!c.brain) await c.connectBrain()
    c.messages.push({ id: randomId(), role: 'user', content: text })
    c.setBusy(true)
    await c.pushState()
    let pageContext = ''
    try {
      const page = await c.backend.getPageContext()
      pageContext = `URL: ${page.url}\nTitle: ${page.title}\n\n${page.snapshot}`
    } catch {
      pageContext = '(no page)'
    }
    await c.brain?.prompt({
      text,
      mode: skill === 'summarize' || skill === 'explain' ? 'ask' : c.mode,
      pageContext
    })
  })

  ipcMain.handle('approvals:resolve', (_e, id: string, allow: boolean) => ctx().approvals.resolve(id, allow))
  ipcMain.handle('mcp:config', async () => {
    const c = ctx()
    const server = await ensureHttp(c.backend)
    return mcpConfigSnippet(server.port, token)
  })
  ipcMain.handle(
    'acp:permission',
    (_e, requestId: number, optionId: 'allow-once' | 'allow-always' | 'reject-once') => {
      ctx().brain?.respondPermission?.(requestId, optionId)
    }
  )
  ipcMain.handle(
    'acp:answerQuestion',
    (_e, requestId: number, answers: Array<{ questionId: string; selectedOptionIds: string[] }>) => {
      ctx().brain?.respondAskQuestion?.(requestId, answers)
    }
  )
  ipcMain.handle('acp:plan', (_e, requestId: number, accepted: boolean) => {
    ctx().brain?.respondPlan?.(requestId, accepted)
  })

  ipcMain.handle('shields:get', () => {
    const shell = focused()
    const page = shell.tabs.list().find((t) => t.active)
    return {
      mode: settings.shields.mode,
      enabled: page ? shields.hostEnabled(page.url) : true,
      stats: shields.getStats(),
      host: page ? safeHost(page.url) : ''
    }
  })
  ipcMain.handle('shields:set', async (_e, patch: { mode?: 'standard' | 'aggressive'; enabled?: boolean }) => {
    const shell = focused()
    const page = shell.tabs.list().find((t) => t.active)
    if (patch.mode) settings.shields.mode = patch.mode
    if (typeof patch.enabled === 'boolean' && page) {
      try {
        const host = new URL(page.url).hostname
        settings.shields.sites[host] = { enabled: patch.enabled }
      } catch {
        /* ignore */
      }
    }
    shields.configure(settings.shields)
    await shields.setFingerprintPreload(shell.session, settings.shields.mode === 'aggressive')
    await saveSettings(settings)
    await ctx().pushState()
    return true
  })

  ipcMain.handle('windows:newPrivate', () => openWindow('private'))
  ipcMain.handle('windows:newTor', () => openWindow('tor'))

  ipcMain.handle('window:minimize', () => focused().window.minimize())
  ipcMain.handle('window:maximize', () => {
    const w = focused().window
    if (w.isMaximized()) w.unmaximize()
    else w.maximize()
  })
  ipcMain.handle('window:close', () => focused().window.close())

  shields.onStats((stats) => {
    const sh = focused()
    if (sh) broadcast(sh, 'shields:stats', stats)
  })
  setInterval(() => shields.flush(), 250)

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }]
      },
      {
        label: 'File',
        submenu: [
          {
            label: 'New Tab',
            accelerator: 'CmdOrCtrl+T',
            click: () => focused()?.tabs.create()
          },
          {
            label: 'New Private Window',
            accelerator: 'CmdOrCtrl+Shift+N',
            click: () => void openWindow('private')
          },
          {
            label: 'New Tor Window',
            accelerator: 'CmdOrCtrl+Shift+U',
            click: () => void openWindow('tor')
          },
          {
            label: 'Close Tab',
            accelerator: 'CmdOrCtrl+W',
            click: () => {
              const t = focused()?.tabs.list().find((x) => x.active)
              if (t) focused().tabs.close(t.id)
            }
          }
        ]
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' }
        ]
      },
      {
        label: 'View',
        submenu: [
          {
            label: 'Toggle Jack',
            accelerator: 'CmdOrCtrl+Shift+J',
            click: () => {
              focused()?.layout.toggle()
              void ctx().pushState()
            }
          },
          { role: 'reload' },
          { role: 'toggleDevTools' }
        ]
      },
      {
        label: 'Go',
        submenu: [
          { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => focused()?.tabs.back() },
          { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => focused()?.tabs.forward() }
        ]
      }
    ])
  )

  app.on('browser-window-focus', () => {
    globalShortcut.register('CmdOrCtrl+L', () => {
      const sh = focused()
      if (sh) broadcast(sh, 'chrome:focusOmnibox', null)
    })
  })
  app.on('browser-window-blur', () => globalShortcut.unregisterAll())

  await openWindow('normal')
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function randomId(): string {
  return Math.random().toString(36).slice(2)
}
