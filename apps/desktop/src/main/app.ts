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
import { createBrain, type BrainAttachment, type BrainProvider } from '@jackfruit/providers'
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

type MessageAttachment = {
  id: string
  name?: string
  mimeType: string
  /** data URL for UI preview (may be omitted after send to save memory) */
  previewUrl?: string
}

type ChatMsg = {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  streaming?: boolean
  status?: 'queued' | 'sending' | 'sent'
  attachments?: MessageAttachment[]
}

type QueuedPrompt = {
  id: string
  messageId: string
  text: string
  attachments: BrainAttachment[]
  mode: 'ask' | 'plan' | 'agent'
}

const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024

function parseAttachments(
  raw: Array<{ mimeType?: string; data?: string; name?: string; dataUrl?: string }> | undefined
): { brain: BrainAttachment[]; ui: MessageAttachment[] } {
  const brain: BrainAttachment[] = []
  const ui: MessageAttachment[] = []
  for (const item of raw || []) {
    let mimeType = item.mimeType || ''
    let data = item.data || ''
    const name = item.name
    if (item.dataUrl?.startsWith('data:')) {
      const m = /^data:([^;]+);base64,(.+)$/s.exec(item.dataUrl)
      if (m) {
        mimeType = mimeType || m[1]
        data = m[2]
      }
    }
    if (!mimeType.startsWith('image/') || !data) continue
    const approxBytes = Math.floor((data.length * 3) / 4)
    if (approxBytes > MAX_ATTACHMENT_BYTES) continue
    const id = randomId()
    brain.push({ mimeType, data, name })
    ui.push({
      id,
      name,
      mimeType,
      previewUrl: `data:${mimeType};base64,${data}`
    })
  }
  return { brain, ui }
}

function focused(): Shell {
  return windows.find((w) => w.window.isFocused()) ?? windows[windows.length - 1]
}

function broadcast(shell: Shell, channel: string, payload: unknown): void {
  if (!shell.chrome.webContents.isDestroyed()) {
    shell.chrome.webContents.send(channel, payload)
  }
  for (const tab of shell.tabs.list()) {
    if (!tab.url.includes('settings.html')) continue
    const rec = shell.tabs.get(tab.id)
    if (rec?.view && !rec.view.webContents.isDestroyed()) {
      rec.view.webContents.send(channel, payload)
    }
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
    shell.layout.setCompanionWidth(settings.companionWidth)
    windows.push(shell)

    const { approvals, backend } = backendFor(shell)
    let brain: BrainProvider | null = null
    let busy = false
    let mode: 'ask' | 'plan' | 'agent' = 'ask'
    let statusChip = ''
    let conversationId = ''
    let taskSteps: Array<{ id: string; label: string; status: 'active' | 'done' | 'error' }> = []
    const messages: ChatMsg[] = []
    const promptQueue: QueuedPrompt[] = []
    let draining = false

    const queueSnapshot = () =>
      promptQueue.map((q, i) => ({
        id: q.id,
        messageId: q.messageId,
        text: q.text.slice(0, 120),
        attachmentCount: q.attachments.length,
        position: i + 1
      }))

    const getPageContext = async (): Promise<string> => {
      try {
        const page = await backend.getPageContext()
        return `URL: ${page.url}\nTitle: ${page.title}\n\n${page.snapshot}`
      } catch {
        return '(no page)'
      }
    }

    const runPromptNow = async (item: {
      messageId: string
      text: string
      attachments: BrainAttachment[]
      mode: 'ask' | 'plan' | 'agent'
      taskLabel?: string
    }): Promise<void> => {
      if (!brain) await connectBrain()
      const msg = messages.find((m) => m.id === item.messageId)
      if (msg) msg.status = 'sending'
      beginTaskInner(
        item.taskLabel ||
          (item.mode === 'agent' ? 'Starting automation…' : item.mode === 'plan' ? 'Planning…' : 'Thinking…')
      )
      busy = true
      await pushState()
      const pageContext = await getPageContext()
      try {
        await brain?.prompt({
          text: item.text,
          mode: item.mode,
          pageContext,
          attachments: item.attachments.length ? item.attachments : undefined
        })
      } catch (err) {
        messages.push({
          id: randomId(),
          role: 'system',
          content: err instanceof Error ? err.message : String(err)
        })
        busy = false
        finishTaskSteps(false)
        if (msg) msg.status = 'sent'
        await pushState()
        void drainQueue()
      }
    }

    const beginTaskInner = (label = 'Starting…'): void => {
      taskSteps = []
      pushTaskStep(label)
    }

    const enqueueOrRun = async (opts: {
      text: string
      attachments?: Array<{ mimeType?: string; data?: string; name?: string; dataUrl?: string }>
      mode?: 'ask' | 'plan' | 'agent'
      taskLabel?: string
    }): Promise<void> => {
      const text = opts.text.trim()
      const parsed = parseAttachments(opts.attachments)
      if (!text && !parsed.brain.length) return
      if (!conversationId) await startNewChat()
      if (!brain) await connectBrain()

      const messageId = randomId()
      const display =
        text || (parsed.ui.length ? `${parsed.ui.length} image${parsed.ui.length > 1 ? 's' : ''}` : '')
      messages.push({
        id: messageId,
        role: 'user',
        content: display,
        status: busy || draining ? 'queued' : 'sending',
        attachments: parsed.ui.length ? parsed.ui : undefined
      })

      const item: QueuedPrompt = {
        id: randomId(),
        messageId,
        text: text || '(see attached image)',
        attachments: parsed.brain,
        mode: opts.mode || mode
      }

      if (busy || draining) {
        promptQueue.push(item)
        await pushState()
        return
      }

      await runPromptNow({ ...item, taskLabel: opts.taskLabel })
    }

    const drainQueue = async (): Promise<void> => {
      if (busy || draining || !promptQueue.length) return
      draining = true
      const next = promptQueue.shift()!
      draining = false
      await runPromptNow(next)
    }

    const clearQueue = async (): Promise<void> => {
      const ids = new Set(promptQueue.map((q) => q.messageId))
      promptQueue.splice(0, promptQueue.length)
      for (let i = messages.length - 1; i >= 0; i--) {
        if (ids.has(messages[i].id) && messages[i].status === 'queued') messages.splice(i, 1)
      }
      await pushState()
    }

    const removeQueued = async (queueId: string): Promise<void> => {
      const idx = promptQueue.findIndex((q) => q.id === queueId)
      if (idx < 0) return
      const [removed] = promptQueue.splice(idx, 1)
      const mi = messages.findIndex((m) => m.id === removed.messageId)
      if (mi >= 0 && messages[mi].status === 'queued') messages.splice(mi, 1)
      await pushState()
    }

    const moveQueued = async (queueId: string, direction: 'up' | 'down'): Promise<void> => {
      const idx = promptQueue.findIndex((q) => q.id === queueId)
      if (idx < 0) return
      const swap = direction === 'up' ? idx - 1 : idx + 1
      if (swap < 0 || swap >= promptQueue.length) return
      const tmp = promptQueue[idx]
      promptQueue[idx] = promptQueue[swap]
      promptQueue[swap] = tmp
      await pushState()
    }

    const pushTaskStep = (label: string): void => {
      const text = label.trim()
      if (!text) return
      for (const s of taskSteps) {
        if (s.status === 'active') s.status = 'done'
      }
      const last = taskSteps[taskSteps.length - 1]
      if (last && last.label === text) {
        last.status = 'active'
        return
      }
      taskSteps.push({ id: randomId(), label: text, status: 'active' })
      if (taskSteps.length > 14) taskSteps = taskSteps.slice(-14)
    }

    const finishTaskSteps = (ok: boolean): void => {
      for (const s of taskSteps) {
        if (s.status === 'active') s.status = ok ? 'done' : 'error'
      }
      if (ok && taskSteps.length) {
        const last = taskSteps[taskSteps.length - 1]
        if (last.label !== 'Done') taskSteps.push({ id: randomId(), label: 'Done', status: 'done' })
      }
    }

    const persistChat = async (): Promise<void> => {
      if (!conversationId || !messages.length) return
      const existing = await memory.get(conversationId)
      const title = (messages.find((m) => m.role === 'user')?.content || existing?.title || 'New chat').slice(0, 80)
      await memory.upsert({
        id: conversationId,
        title,
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now(),
        messages: messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: Date.now()
        }))
      })
    }

    const loadConversation = async (id: string): Promise<void> => {
      const convo = await memory.get(id)
      messages.splice(0, messages.length)
      taskSteps = []
      statusChip = ''
      promptQueue.splice(0, promptQueue.length)
      if (convo) {
        conversationId = convo.id
        for (const m of convo.messages) {
          messages.push({ id: m.id, role: m.role, content: m.content, status: 'sent' })
        }
      }
      await pushState()
    }

    const startNewChat = async (): Promise<void> => {
      await persistChat()
      const convo = await memory.create('New chat')
      conversationId = convo.id
      messages.splice(0, messages.length)
      taskSteps = []
      statusChip = ''
      promptQueue.splice(0, promptQueue.length)
      shell.tabs.newAgentSession()
      await pushState()
    }

    const pushState = async (): Promise<void> => {
      const binary = await findCursorAgent(settings.brain.acpBinary || undefined)
      const status = await getAgentStatus(binary)
      const install = installInstructions()
      const page = shell.tabs.list().find((t) => t.active) ?? null
      const history = await memory.list()
      broadcast(shell, 'companion:state', {
        messages,
        mode,
        busy,
        statusChip,
        taskSteps,
        queue: queueSnapshot(),
        conversationId,
        history: history.map((h) => ({
          id: h.id,
          title: h.title,
          updatedAt: h.updatedAt,
          preview: h.messages.find((m) => m.role === 'user')?.content?.slice(0, 100) || ''
        })),
        page,
        tabs: shell.tabs.list(),
        companionOpen: shell.layout.companionOpen,
        companionWidth: shell.layout.companionWidth,
        model: settings.brain.acpModel || 'auto',
        skills: settings.skills,
        settings: settings.brain,
        zoomFactor: settings.zoomFactor,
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
      broadcast(shell, 'layout:updated', {
        companionOpen: shell.layout.companionOpen,
        companionWidth: shell.layout.companionWidth,
        kind: shell.kind
      })
      broadcast(shell, 'shields:stats', shields.getStats())
      broadcast(shell, 'zoom:updated', settings.zoomFactor)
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
          if (chip) {
            statusChip = chip
            pushTaskStep(chip)
          }
        } else if (event.type === 'error') {
          const msg = event.message.replace(/\/Users\/[^\s]+|\/home\/[^\s]+|C:\\[^\s]+/g, 'Cursor CLI')
          messages.push({ id: randomId(), role: 'system', content: msg })
          finishTaskSteps(false)
        } else if (event.type === 'done') {
          const last = messages[messages.length - 1]
          if (last) last.streaming = false
          for (const m of messages) {
            if (m.status === 'sending') m.status = 'sent'
          }
          busy = false
          statusChip = ''
          finishTaskSteps(true)
          shell.tabs.detachDebugger()
          void persistChat()
          void drainQueue()
        } else if (event.type === 'permission') {
          broadcast(shell, 'acp:permission', event)
        } else if (event.type === 'ask_question') {
          shell.layout.setOpen(true)
          pushTaskStep('Waiting for your answer…')
          broadcast(shell, 'acp:ask_question', event)
        } else if (event.type === 'create_plan') {
          shell.layout.setOpen(true)
          pushTaskStep('Plan ready — review it')
          broadcast(shell, 'acp:create_plan', event)
        } else if (event.type === 'status') {
          const chip = humanStatus(event)
          if (chip) {
            statusChip = chip
            pushTaskStep(chip)
          }
        } else if (event.type === 'todos') {
          pushTaskStep('Updating tasks…')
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
      persistChat,
      loadConversation,
      startNewChat,
      get conversationId() {
        return conversationId
      },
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
      },
      beginTask: (label = 'Starting…') => {
        beginTaskInner(label)
      },
      failTask: () => {
        finishTaskSteps(false)
      },
      enqueueOrRun,
      clearQueue,
      removeQueued,
      moveQueued,
      drainQueue,
      get queue() {
        return promptQueue
      }
    }

    shell.tabs.setZoomFactor(settings.zoomFactor)
    shell.tabs.create()
    const existing = await memory.list()
    if (existing[0]) await loadConversation(existing[0].id)
    else await startNewChat()
    await pushState()
    return shell
  }

  type Ctx = {
    pushState: () => Promise<void>
    connectBrain: () => Promise<void>
    persistChat: () => Promise<void>
    loadConversation: (id: string) => Promise<void>
    startNewChat: () => Promise<void>
    conversationId: string
    brain: BrainProvider | null
    setBrain: (b: BrainProvider | null) => void
    busy: boolean
    setBusy: (v: boolean) => void
    mode: 'ask' | 'plan' | 'agent'
    setMode: (m: 'ask' | 'plan' | 'agent') => void
    messages: ChatMsg[]
    backend: ElectronBrowserBackend
    approvals: ApprovalHub
    statusChip: string
    setStatusChip: (s: string) => void
    beginTask: (label?: string) => void
    failTask: () => void
    enqueueOrRun: (opts: {
      text: string
      attachments?: Array<{ mimeType?: string; data?: string; name?: string; dataUrl?: string }>
      mode?: 'ask' | 'plan' | 'agent'
      taskLabel?: string
    }) => Promise<void>
    clearQueue: () => Promise<void>
    removeQueued: (queueId: string) => Promise<void>
    moveQueued: (queueId: string, direction: 'up' | 'down') => Promise<void>
    drainQueue: () => Promise<void>
  }

  const ctx = (): Ctx => (focused() as Shell & { _ctx: Ctx })._ctx

  const applyZoom = async (next: number): Promise<number> => {
    settings.zoomFactor = Math.min(3, Math.max(0.5, Math.round(next * 100) / 100))
    focused().tabs.setZoomFactor(settings.zoomFactor)
    await saveSettings(settings)
    broadcast(focused(), 'zoom:updated', settings.zoomFactor)
    return settings.zoomFactor
  }

  ipcMain.handle('tabs:list', () => focused().tabs.list())
  ipcMain.handle('tabs:create', (_e, url?: string) => focused().tabs.create(url))
  ipcMain.handle('tabs:close', (_e, id: string) => focused().tabs.close(id))
  ipcMain.handle('tabs:select', (_e, id: string) => focused().tabs.select(id))
  ipcMain.handle('tabs:navigate', (_e, url: string) => focused().tabs.navigate(url))
  ipcMain.handle('tabs:back', () => focused().tabs.back())
  ipcMain.handle('tabs:forward', () => focused().tabs.forward())
  ipcMain.handle('tabs:reload', () => focused().tabs.reload())
  ipcMain.handle('tabs:closeAgent', () => {
    focused().tabs.closeAgentTabs()
    return focused().tabs.list()
  })
  ipcMain.handle('tabs:openSettings', () => focused().tabs.openSettings())

  ipcMain.handle('history:list', () => memory.list())
  ipcMain.handle('history:open', async (_e, id: string) => {
    await ctx().loadConversation(id)
    focused().layout.setOpen(true)
    return true
  })
  ipcMain.handle('history:new', async () => {
    await ctx().startNewChat()
    focused().layout.setOpen(true)
    return true
  })
  ipcMain.handle('history:delete', async (_e, id: string) => {
    await memory.remove(id)
    const c = ctx()
    if (c.conversationId === id) await c.startNewChat()
    else await c.pushState()
    return true
  })
  ipcMain.handle('history:clear', async () => {
    await memory.clear()
    await ctx().startNewChat()
    return true
  })

  ipcMain.handle('zoom:get', () => settings.zoomFactor)
  ipcMain.handle('zoom:set', (_e, factor: number) => applyZoom(factor))
  ipcMain.handle('zoom:in', () => applyZoom(settings.zoomFactor + 0.1))
  ipcMain.handle('zoom:out', () => applyZoom(settings.zoomFactor - 0.1))
  ipcMain.handle('zoom:reset', () => applyZoom(1))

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
  ipcMain.handle('layout:setCompanionWidth', async (_e, width: number, persist = true) => {
    const shell = focused()
    const next = shell.layout.setCompanionWidth(width)
    if (persist) {
      settings.companionWidth = next
      await saveSettings(settings)
    }
    broadcast(shell, 'layout:updated', {
      companionOpen: shell.layout.companionOpen,
      companionWidth: shell.layout.companionWidth,
      kind: shell.kind
    })
    return next
  })
  ipcMain.handle('layout:getCompanionWidth', () => focused().layout.companionWidth)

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
  ipcMain.handle('companion:setModel', async (_e, model: string) => {
    settings.brain.acpModel = model || 'auto'
    await saveSettings(settings)
    const c = ctx()
    if (c.brain) await c.connectBrain()
    else await c.pushState()
    return settings.brain.acpModel
  })
  ipcMain.handle('skills:list', () => settings.skills)
  ipcMain.handle('skills:save', async (_e, skill: { id: string; name: string; prompt: string }) => {
    const idx = settings.skills.findIndex((s) => s.id === skill.id)
    if (idx >= 0) settings.skills[idx] = skill
    else settings.skills.push(skill)
    await saveSettings(settings)
    await ctx().pushState()
    return settings.skills
  })
  ipcMain.handle('skills:delete', async (_e, id: string) => {
    settings.skills = settings.skills.filter((s) => s.id !== id)
    await saveSettings(settings)
    await ctx().pushState()
    return settings.skills
  })
  ipcMain.handle('companion:cancel', async () => {
    const c = ctx()
    await c.brain?.cancel()
    c.setBusy(false)
    c.setStatusChip('')
    c.failTask()
    for (const m of c.messages) {
      if (m.status === 'sending') m.status = 'sent'
    }
    focused().tabs.detachDebugger()
    await c.pushState()
    // Leave queued messages; resume next if any
    await c.drainQueue()
  })
  ipcMain.handle(
    'companion:send',
    async (
      _e,
      payload:
        | string
        | {
            text?: string
            attachments?: Array<{ mimeType?: string; data?: string; name?: string; dataUrl?: string }>
          }
    ) => {
      const text = typeof payload === 'string' ? payload : payload?.text || ''
      const attachments = typeof payload === 'string' ? undefined : payload?.attachments
      await ctx().enqueueOrRun({ text, attachments })
    }
  )
  ipcMain.handle('companion:skill', async (_e, skill: string | { id?: string; prompt?: string }) => {
    const fromStore =
      typeof skill === 'string' ? settings.skills.find((s) => s.id === skill || s.name === skill) : null
    const text =
      (typeof skill === 'object' && skill.prompt) ||
      fromStore?.prompt ||
      (typeof skill === 'string' ? skill : '')
    if (!text.trim()) return
    const skillId = typeof skill === 'string' ? skill : skill.id
    await ctx().enqueueOrRun({
      text,
      mode: skillId === 'summarize' || skillId === 'explain' ? 'ask' : undefined,
      taskLabel: 'Running skill…'
    })
  })
  ipcMain.handle('companion:queueClear', () => ctx().clearQueue())
  ipcMain.handle('companion:queueRemove', (_e, id: string) => ctx().removeQueued(id))
  ipcMain.handle('companion:queueMove', (_e, id: string, direction: 'up' | 'down') =>
    ctx().moveQueued(id, direction)
  )
  ipcMain.handle('companion:newChat', () => ctx().startNewChat())
  ipcMain.handle('companion:openChat', (_e, id: string) => ctx().loadConversation(id))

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
            label: 'New Chat',
            accelerator: 'CmdOrCtrl+N',
            click: () => void ctx().startNewChat()
          },
          {
            label: 'Settings…',
            accelerator: 'CmdOrCtrl+,',
            click: () => focused()?.tabs.openSettings()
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
          },
          {
            label: 'Close Jack Tabs',
            click: () => focused()?.tabs.closeAgentTabs()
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
          { type: 'separator' },
          {
            label: 'Zoom In',
            accelerator: 'CmdOrCtrl+=',
            click: () => void applyZoom(settings.zoomFactor + 0.1)
          },
          {
            label: 'Zoom Out',
            accelerator: 'CmdOrCtrl+-',
            click: () => void applyZoom(settings.zoomFactor - 0.1)
          },
          {
            label: 'Actual Size',
            accelerator: 'CmdOrCtrl+0',
            click: () => void applyZoom(1)
          },
          { type: 'separator' },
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
