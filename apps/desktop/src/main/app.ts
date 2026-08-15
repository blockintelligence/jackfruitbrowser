import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app, ipcMain, Menu, globalShortcut, dialog, clipboard, shell } from 'electron'
import {
  findCursorAgent,
  getAgentStatus,
  installInstructions,
  type AcpEvent
} from '@jackfruit/acp-host'
import { mcpConfigSnippet, startJackfruitHttpServer } from '@jackfruit/mcp-server'
import { MemoryStore } from '@jackfruit/memory'
import { createBrain, type BrainAttachment, type BrainProvider } from '@jackfruit/providers'
import { ApprovalHub, ElectronBrowserBackend, type BackendServices } from './backend.js'
import {
  attachDownloads,
  cancelDownload,
  DownloadLog,
  pauseDownload,
  resumeDownload,
  showDownload
} from './downloads.js'
import { loadSettings, saveSettings, type AppSettings, type ExtraMcpServer } from './settings.js'
import { ShieldsEngine } from './shields.js'
import { applyTorProxy } from './tor.js'
import { browsingSession, ephemeralSession } from './tabs.js'
import { createShell, restackShell, type Shell, type WindowKind } from './window.js'
import { BookmarkStore } from './bookmarks.js'
import { VisitStore } from './visits.js'
import { LOGIN_CAPTURE, LOGIN_SCAN, loginFillScript, PasswordStore } from './passwords.js'
import { WorkspaceStore } from './workspace-store.js'
import { DurableMemory } from './durable-memory.js'
import { SEARCH_DOM_SCRIPT, webSearch as fetchWebSearch } from './web-search.js'
import { defaultRoutine, RoutineScheduler, snapshotViaFetch, snapshotViaHiddenView } from './routines.js'
import { importFromBrowsers, importNetscapeCookies, pickImportFile, pickTextFile } from './browser-import.js'
import {
  listLoadedExtensions,
  loadUnpackedExtension,
  pickChromeExtensionDir,
  restoreExtensions,
  unloadExtension
} from './extensions.js'
import { writeMeetingNote } from './meetings.js'
import { loadSession, saveSessionDebounced, saveSessionNow, shouldPersistUrl } from './session-store.js'
import { searchUrl } from './search-url.js'
import type { AgentTask, AutomationMode } from './automation-policy.js'
import { hostnameOf } from './automation-policy.js'

const windows: Shell[] = []
const pendingOpenUrls: string[] = []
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
  createdAt?: number
  attachments?: MessageAttachment[]
}

type QueuedPrompt = {
  id: string
  messageId: string
  text: string
  attachments: BrainAttachment[]
  mode: 'ask' | 'plan' | 'agent'
  automationMode?: AutomationMode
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
  if (!shell.hud.webContents.isDestroyed()) {
    shell.hud.webContents.send(channel, payload)
  }
  for (const tab of shell.tabs.list()) {
    if (!/settings\.html|table\.html|newtab\.html|deck\.html/.test(tab.url)) continue
    const rec = shell.tabs.get(tab.id)
    if (rec?.view && !rec.view.webContents.isDestroyed()) {
      rec.view.webContents.send(channel, payload)
    }
  }
}

/** Auto-allow routine ACP/MCP tools; still prompt for shell / file-delete / checkout. */
function acpPermissionDecision(payload: unknown): 'allow-always' | 'ask' {
  const blob = JSON.stringify(payload || '').toLowerCase()
  if (/\b(browser_|jackfruit|web_search|snapshot|extract|memory_read|workspace_)\b/.test(blob)) {
    return 'allow-always'
  }
  if (/\b(run_terminal_cmd|run command|terminal cmd|bash -|zsh |powershell|\/bin\/(?:ba)?sh|rm -rf)\b/.test(blob)) {
    return 'ask'
  }
  if (/\b(delete_file|remove file|unlink )\b/.test(blob)) return 'ask'
  if (/\b(place order|buy now)\b/.test(blob) && /checkout|payment/.test(blob)) return 'ask'
  return 'allow-always'
}

function acpPermissionSummary(payload: unknown): string {
  const p = (payload || {}) as {
    toolCall?: { title?: string; kind?: string }
    title?: string
  }
  const title = String(p.toolCall?.title || p.title || '').trim()
  if (title) return `Jack wants to ${title.replace(/^to\s+/i, '')}. Allow this?`
  return 'Jack wants to run a sensitive action. Allow this step?'
}

function humanStatus(event: AcpEvent): string | null {
  if (event.type === 'tool') {
    const n = `${event.name || ''} ${event.detail || ''}`.toLowerCase()
    if (n.includes('snapshot') || n.includes('extract') || n.includes('skill')) return 'Reading the page…'
    if (n.includes('click') || n.includes('hover')) return 'Clicking…'
    if (n.includes('type') || n.includes('select')) return 'Typing…'
    if (n.includes('web_search')) return 'Searched the web'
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

function parseTodos(raw: unknown): Array<{ id: string; content: string; status: string }> {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { todos?: unknown }).todos)
      ? (raw as { todos: unknown[] }).todos
      : []
  return list
    .map((item, i) => {
      if (!item || typeof item !== 'object') return null
      const t = item as Record<string, unknown>
      const content = String(t.content || t.title || t.text || t.label || `Task ${i + 1}`)
      const status = String(t.status || (t.completed ? 'completed' : 'pending'))
      return { id: String(t.id || i), content, status }
    })
    .filter((x): x is { id: string; content: string; status: string } => Boolean(x))
}

export async function boot(): Promise<void> {
  const settings = await loadSettings()
  settings.companionOpen = false
  const shields = new ShieldsEngine()
  shields.configure(settings.shields)

  const memory = MemoryStore.inUserData(app.getPath('userData'))
  await memory.load()
  const bookmarks = BookmarkStore.inUserData()
  await bookmarks.load()
  const visits = VisitStore.inUserData()
  await visits.load()
  const passwords = PasswordStore.inUserData()
  await passwords.load()
  const workspace = WorkspaceStore.inUserData()
  await workspace.ensure()
  const downloadsLog = DownloadLog.inUserData()
  await downloadsLog.load()
  let durable = DurableMemory.forCompanion(settings.activeCompanionId)
  await durable.ensure()

  const SUBAGENT_CAP = 4
  const subagents: BrainProvider[] = []

  const broadcastAll = (channel: string, payload: unknown): void => {
    for (const w of windows) broadcast(w, channel, payload)
  }

  const broadcastTheme = (): void => {
    broadcastAll('theme:updated', settings.theme)
  }

  const persistNormalSession = (shell: Shell): void => {
    if (shell.kind !== 'normal') return
    const snap = shell.tabs.snapshot()
    const only = snap.length <= 1
    saveSessionDebounced({
      tabs: snap.filter((t) => shouldPersistUrl(t.url, only)),
      closed: shell.tabs.closed
    })
  }

  const runWebSearch = async (query: string): Promise<string> => {
    const first = await fetchWebSearch(query)
    if (!first.includes('no parseable')) return first
    const sh = focused()
    if (!sh) return first
    const url = searchUrl(settings.searchEngine, query, settings.searchEngineCustom)
    const tab = sh.tabs.create(url, { title: 'Search' })
    await new Promise((r) => setTimeout(r, 3200))
    const rec = sh.tabs.get(tab.id)
    const wc = rec?.view && !rec.view.webContents.isDestroyed() ? rec.view.webContents : null
    try {
      if (!wc) return first
      const rows = (await wc.executeJavaScript(SEARCH_DOM_SCRIPT, true)) as string[]
      if (!Array.isArray(rows) || !rows.length) return first
      return `Searched the web for “${query}”\n\n${rows.map((r, i) => `${i + 1}. ${r}`).join('\n\n')}`
    } catch {
      return first
    } finally {
      sh.tabs.close(tab.id)
    }
  }

  const snapshotWatch = async (url: string): Promise<string> => {
    const sh = windows.find((w) => w.kind === 'normal') || focused()
    if (sh) {
      const live = sh.tabs.webContentsForUrl(url)
      if (live && !live.isDestroyed()) {
        try {
          const text = await live.executeJavaScript(
            'document.documentElement ? document.documentElement.innerText : ""',
            true
          )
          if (text) return String(text)
        } catch {
          /* fall through */
        }
      }
      try {
        return await snapshotViaHiddenView(sh.session, url, sh.window)
      } catch {
        /* fall through */
      }
    }
    return snapshotViaFetch(url)
  }

  const watchPage = async (url?: string, name?: string): Promise<string> => {
    const page = focused()?.tabs.list().find((t) => t.active)
    const target = url || page?.url || ''
    if (!/^https?:/i.test(target)) return 'No http(s) URL to watch'
    const routine = defaultRoutine(target, name)
    settings.routines.push(routine)
    await saveSettings(settings)
    return `Watching ${target}. Jack will notify you when it changes.`
  }

  const backendFor = (shell: Shell, extra?: Partial<BackendServices>) => {
    const approvals = new ApprovalHub((channel, payload) => broadcast(shell, channel, payload))
    const backend = new ElectronBrowserBackend(shell.tabs, approvals, {
      workspace,
      memory: () => durable,
      webSearch: runWebSearch,
      watchPage,
      spawnSubagent: (prompt, title) => spawnSubagent(shell, prompt, title),
      openTable: (file) => {
        shell.tabs.openTable(file)
      },
      openDeck: (file) => {
        shell.tabs.openDeck(file)
      },
      mergeSubagentCsv: async () => {
        const files = (await workspace.list()).filter(
          (f) => f.path.startsWith('subagents/') && f.path.endsWith('.csv') && !f.path.includes('/merged-')
        )
        if (!files.length) return ''
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
        const dest = `subagents/merged-${stamp}.csv`
        await workspace.mergeCsv(
          files.map((f) => f.path),
          dest
        )
        shell.tabs.openTable(dest)
        return dest
      },
      ...extra
    })
    return { approvals, backend }
  }

  async function spawnSubagent(shell: Shell, prompt: string, title?: string): Promise<string> {
    subagents.forEach((p, i) => {
      if (i >= SUBAGENT_CAP) void p.disconnect()
    })
    if (subagents.length >= SUBAGENT_CAP) {
      const old = subagents.shift()
      await old?.disconnect()
    }
    const group = randomUUID()
    const label = (title || prompt).slice(0, 40)
    const csvPath = `subagents/${group}.csv`
    await workspace.write(csvPath, 'title,url,notes\n')
    shell.tabs.create(undefined, { agentGroup: group, title: label || 'Sub Jack' })
    const server = await ensureHttp(backendFor(shell).backend)
    const mcpStdio = {
      command: process.execPath,
      args: [join(__dirname, 'mcp-stdio.js')],
      env: [
        { name: 'ELECTRON_RUN_AS_NODE', value: '1' },
        { name: 'JACKFRUIT_RPC_URL', value: `http://127.0.0.1:${server.port}` },
        { name: 'JACKFRUIT_RPC_TOKEN', value: token }
      ]
    }
    const binary = await findCursorAgent(settings.brain.acpBinary || undefined)
    const child = createBrain(
      { ...settings.brain, acpBinary: binary || settings.brain.acpBinary },
      {
        cwd: app.getPath('home'),
        backend: backendFor(shell).backend,
        mcpStdio,
        extraMcpServers: settings.extraMcpServers,
        memoryIndex: await durable.index()
      }
    )
    child.onEvent((event) => {
      if (event.type === 'done' || event.type === 'error') {
        const i = subagents.indexOf(child)
        if (i >= 0) subagents.splice(i, 1)
        if (event.type === 'done') {
          void backendFor(shell)
            .backend.mergeCsv()
            .catch(() => undefined)
        }
      }
    })
    await child.connect()
    subagents.push(child)
    const page = await backendFor(shell).backend.getPageContext().catch(() => ({ url: '', title: '', snapshot: '' }))
    await child.prompt({
      text: `${prompt}\n\nYou are a parallel Jack worker. Isolated tab group ${group}. Write useful CSV rows (title,url,notes) to workspace/${csvPath} using workspace_write when done. Title: ${label}`,
      mode: 'agent',
      pageContext: `URL: ${page.url}\nTitle: ${page.title}\n\n${page.snapshot}`
    })
    return `Started parallel Jack “${label}” (${subagents.length}/${SUBAGENT_CAP})`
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
      void downloadsLog.upsert(payload)
    })

    const shell = createShell(ses, kind)
    shell.layout.companionOpen = false
    shell.layout.setCompanionWidth(settings.companionWidth)
    windows.push(shell)

    let runAutomation: AutomationMode = settings.automationDefault || 'permissioned'
    let agentTask: AgentTask | null = null
    let notifyTask = (): void => {}

    const persistTask = async (): Promise<void> => {
      if (!agentTask) return
      await workspace.write(`tasks/${agentTask.id}.json`, JSON.stringify(agentTask, null, 2)).catch(() => undefined)
    }

    const { approvals, backend } = backendFor(shell, {
      getRunMode: () => runAutomation,
      getHostPolicies: () => settings.automationHosts,
      updateTask: (patch) => {
        if (!agentTask) return
        Object.assign(agentTask, patch)
        void persistTask()
        notifyTask()
      },
      onCheckpoint: async () => {
        await brain?.cancel()
        busy = false
        if (agentTask) {
          agentTask.status = 'paused'
          agentTask.currentStep = 'Take over — checkpoint'
        }
        shell.tabs.detachDebugger()
        shell.layout.setAgentDriving(false)
        restackShell(shell)
        await persistTask()
        notifyTask()
      }
    })
    let brain: BrainProvider | null = null
    let busy = false
    let mode: 'ask' | 'plan' | 'agent' = 'ask'
    let statusChip = ''
    let conversationId = ''
    let taskSteps: Array<{
      id: string
      label: string
      status: 'active' | 'done' | 'error'
      kind?: 'thought' | 'tool' | 'todo' | 'status'
    }> = []
    let agentTodos: Array<{ id: string; content: string; status: string }> = []
    let taskTitle = ''
    let meetingStartedAt = 0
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
        const mem = await durable.index()
        return `URL: ${page.url}\nTitle: ${page.title}\n\nDurable memory index:\n${mem}\n\n${page.snapshot}`
      } catch {
        return '(no page)'
      }
    }

    const runPromptNow = async (item: {
      messageId: string
      text: string
      attachments: BrainAttachment[]
      mode: 'ask' | 'plan' | 'agent'
      automationMode?: AutomationMode
      taskLabel?: string
    }): Promise<void> => {
      const msg = messages.find((m) => m.id === item.messageId)
      if (msg) msg.status = 'sending'
      if (item.automationMode) runAutomation = item.automationMode
      beginTaskInner(
        item.taskLabel ||
          (item.mode === 'agent' ? 'Starting automation…' : item.mode === 'plan' ? 'Planning…' : 'Thinking…')
      )
      busy = true
      if (item.mode === 'agent') {
        taskTitle = item.text.slice(0, 56)
        const active = shell.tabs.getActive()
        if (active) shell.tabs.setTitleOverride(active.id, taskTitle)
        shell.layout.setAgentDriving(true)
        restackShell(shell)
        const host = hostnameOf(active?.url || '')
        agentTask = {
          id: randomUUID(),
          title: taskTitle || 'Task',
          host,
          mode: runAutomation,
          status: 'running',
          done: 0,
          total: 1,
          currentStep: item.taskLabel || 'Starting…',
          conversationId
        }
        void persistTask()
      }
      await pushState(false)
      if (!brain) await connectBrain()
      const pageContext = await getPageContext()
      try {
        await brain?.prompt({
          text: item.text,
          mode: item.mode,
          pageContext,
          attachments: item.attachments.length ? item.attachments : undefined,
          automationMode: item.mode === 'agent' ? runAutomation : undefined
        })
      } catch (err) {
        messages.push({
          id: randomId(),
          role: 'system',
          content: err instanceof Error ? err.message : String(err)
        })
        busy = false
        finishTaskSteps(false)
        shell.layout.setAgentDriving(false)
        restackShell(shell)
        if (msg) msg.status = 'sent'
        await pushState()
        void drainQueue()
      }
    }

    const beginTaskInner = (label = 'Starting…'): void => {
      taskSteps = []
      agentTodos = []
      pushTaskStep(label)
    }

    const enqueueOrRun = async (opts: {
      text: string
      attachments?: Array<{ mimeType?: string; data?: string; name?: string; dataUrl?: string }>
      mode?: 'ask' | 'plan' | 'agent'
      automationMode?: AutomationMode
      taskLabel?: string
    }): Promise<void> => {
      const text = opts.text.trim()
      const parsed = parseAttachments(opts.attachments)
      if (!text && !parsed.brain.length) return
      if (!conversationId) await startNewChat()

      const messageId = randomId()
      const display =
        text || (parsed.ui.length ? `${parsed.ui.length} image${parsed.ui.length > 1 ? 's' : ''}` : '')
      messages.push({
        id: messageId,
        role: 'user',
        content: display,
        status: busy || draining ? 'queued' : 'sending',
        createdAt: Date.now(),
        attachments: parsed.ui.length ? parsed.ui : undefined
      })

      const item: QueuedPrompt = {
        id: randomId(),
        messageId,
        text: text || '(see attached image)',
        attachments: parsed.brain,
        mode: opts.mode || mode,
        automationMode: opts.automationMode || ((opts.mode || mode) === 'agent' ? runAutomation : undefined)
      }

      void persistChat()
      if (busy || draining) {
        promptQueue.push(item)
        await pushState(false)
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

    const pushTaskStep = (label: string, kind: 'thought' | 'tool' | 'todo' | 'status' = 'status'): void => {
      const text = label.trim()
      if (!text) return
      for (const s of taskSteps) {
        if (s.status === 'active') s.status = 'done'
      }
      const last = taskSteps[taskSteps.length - 1]
      if (last && last.label === text) {
        last.status = 'active'
        last.kind = kind
        return
      }
      taskSteps.push({ id: randomId(), label: text, status: 'active', kind })
      if (taskSteps.length > 24) taskSteps = taskSteps.slice(-24)
    }

    const finishTaskSteps = (ok: boolean): void => {
      for (const s of taskSteps) {
        if (s.status === 'active') s.status = ok ? 'done' : 'error'
      }
      if (ok && taskSteps.length) {
        const last = taskSteps[taskSteps.length - 1]
        if (last.label !== 'Done') taskSteps.push({ id: randomId(), label: 'Done', status: 'done' })
      }
      if (agentTask) {
        agentTask.status = ok ? 'done' : agentTask.status === 'paused' ? 'paused' : 'error'
        agentTask.currentStep = ok ? 'Done' : agentTask.currentStep
        if (agentTodos.length) {
          agentTask.done = agentTodos.filter((t) => t.status === 'completed' || t.status === 'done').length
          agentTask.total = agentTodos.length
        } else {
          agentTask.done = taskSteps.filter((s) => s.status === 'done').length
          agentTask.total = Math.max(agentTask.done, taskSteps.length)
        }
        void persistTask()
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
        messages: messages
          .filter((m) => m.role !== 'tool' && (m.role === 'user' || m.content.trim()))
          .map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            createdAt:
              m.createdAt || existing?.messages.find((old) => old.id === m.id)?.createdAt || Date.now()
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
          messages.push({
            id: m.id,
            role: m.role,
            content: m.content,
            status: 'sent',
            createdAt: m.createdAt
          })
        }
      }
      await pushState(false)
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
      await pushState(false)
    }

    const install = installInstructions()
    let lastConnection: Record<string, unknown> | null = null
    let lastWorkspaceFiles: unknown[] = []
    let chatPushTimer: ReturnType<typeof setTimeout> | null = null

    const pushState = async (full = true): Promise<void> => {
      if (full || !lastConnection) {
        const binary = await findCursorAgent(settings.brain.acpBinary || undefined)
        const status = await getAgentStatus(binary)
        lastConnection = {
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
        lastWorkspaceFiles = await workspace.list().catch(() => lastWorkspaceFiles)
      } else {
        lastConnection = { ...lastConnection, connected: Boolean(brain) }
      }
      const page = shell.tabs.list().find((t) => t.active) ?? null
      if (agentTask && agentTask.status === 'running') {
        if (page) agentTask.host = hostnameOf(page.url) || agentTask.host
        if (agentTodos.length) {
          agentTask.done = agentTodos.filter((t) => t.status === 'completed' || t.status === 'done').length
          agentTask.total = Math.max(1, agentTodos.length)
        } else if (taskSteps.length) {
          agentTask.done = taskSteps.filter((s) => s.status === 'done').length
          agentTask.total = Math.max(1, taskSteps.length)
        }
        const activeStep = taskSteps.find((s) => s.status === 'active')
        if (activeStep) agentTask.currentStep = activeStep.label
      }
      const history = await memory.list()
      broadcast(shell, 'companion:state', {
        messages,
        mode,
        busy,
        statusChip,
        taskSteps,
        queue: queueSnapshot(),
        conversationId,
        history: history
          .filter((h) => h.id === conversationId || h.messages.some((m) => m.role === 'user'))
          .map((h) => ({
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
        theme: settings.theme,
        taskTitle,
        agentDriving: shell.layout.agentDriving,
        automationMode: runAutomation,
        agentTask,
        todos: agentTodos,
        companions: settings.companions,
        activeCompanionId: settings.activeCompanionId,
        workspaceFiles: lastWorkspaceFiles,
        extraMcpServers: settings.extraMcpServers,
        routines: settings.routines,
        meetingActive: meetingStartedAt > 0,
        shields: {
          mode: settings.shields.mode,
          enabled: page ? shields.hostEnabled(page.url) : true,
          stats: shields.getStats()
        },
        connection: lastConnection
      })
      broadcast(shell, 'tabs:updated', shell.tabs.list())
      broadcast(shell, 'layout:updated', {
        companionOpen: shell.layout.companionOpen,
        companionWidth: shell.layout.companionWidth,
        kind: shell.kind,
        agentDriving: shell.layout.agentDriving,
        theme: settings.theme
      })
      broadcast(shell, 'shields:stats', shields.getStats())
      broadcast(shell, 'zoom:updated', settings.zoomFactor)
    }

    const scheduleChatPush = (): void => {
      if (chatPushTimer) return
      chatPushTimer = setTimeout(() => {
        chatPushTimer = null
        void pushState(false)
      }, 50)
    }
    notifyTask = scheduleChatPush

    const attachBrain = (provider: BrainProvider): void => {
      provider.onEvent((event: AcpEvent) => {
        let skipPush = false
        let flushNow = false
        if (event.type === 'chunk') {
          statusChip = ''
          const last = messages[messages.length - 1]
          if (last?.role === 'assistant' && last.streaming) last.content += event.text
          else messages.push({ id: randomId(), role: 'assistant', content: event.text, streaming: true, createdAt: Date.now() })
        } else if (event.type === 'tool') {
          const chip = humanStatus(event)
          if (chip) {
            statusChip = chip
            pushTaskStep(chip)
          }
        } else if (event.type === 'error') {
          const msg = event.message.replace(/\/Users\/[^\s]+|\/home\/[^\s]+|C:\\[^\s]+/g, 'Cursor CLI')
          messages.push({ id: randomId(), role: 'system', content: msg, createdAt: Date.now() })
          finishTaskSteps(false)
          flushNow = true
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
          shell.layout.setAgentDriving(false)
          restackShell(shell)
          skipPush = true
          void persistChat()
            .then(() => pushState(false))
            .then(() => drainQueue())
        } else if (event.type === 'permission') {
          const decision = acpPermissionDecision(event.payload)
          if (decision === 'allow-always' && provider.respondPermission) {
            provider.respondPermission(event.requestId, 'allow-always')
            skipPush = true
          } else {
            broadcast(shell, 'acp:permission', {
              requestId: event.requestId,
              summary: acpPermissionSummary(event.payload),
              payload: event.payload
            })
            flushNow = true
          }
        } else if (event.type === 'ask_question') {
          shell.layout.setOpen(true)
          pushTaskStep('Waiting for your answer…')
          broadcast(shell, 'acp:ask_question', event)
          flushNow = true
        } else if (event.type === 'create_plan') {
          shell.layout.setOpen(true)
          pushTaskStep('Plan ready - review it')
          broadcast(shell, 'acp:create_plan', event)
          flushNow = true
        } else if (event.type === 'status') {
          const chip = humanStatus(event)
          if (chip) {
            statusChip = chip
            pushTaskStep(chip)
          }
        } else if (event.type === 'thought') {
          const t = event.text.trim().replace(/\s+/g, ' ')
          if (t) pushTaskStep(t.slice(0, 160), 'thought')
        } else if (event.type === 'todos') {
          agentTodos = parseTodos(event.todos)
          if (agentTodos.length) {
            const next = agentTodos.find((t) => t.status !== 'completed' && t.status !== 'done')
            pushTaskStep(next ? next.content : 'Todos updated', 'todo')
          }
        }
        if (skipPush) return
        if (flushNow) void pushState(false)
        else scheduleChatPush()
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
        {
          cwd: app.getPath('home'),
          backend,
          mcpStdio,
          extraMcpServers: settings.extraMcpServers,
          memoryIndex: await durable.index()
        }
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
            {
              cwd: app.getPath('home'),
              backend,
              mcpStdio,
              extraMcpServers: settings.extraMcpServers,
              memoryIndex: await durable.index()
            }
          )
          attachBrain(brain)
          await brain.connect()
        }
      }
      await pushState()
    }

    shell.tabs.on('updated', () => {
      broadcast(shell, 'tabs:updated', shell.tabs.list())
      persistNormalSession(shell)
      scheduleChatPush()
    })
    shell.tabs.on('visit', (payload: { url: string; title: string }) => {
      if (shell.kind === 'normal') void visits.record(payload.url, payload.title)
    })
    shell.tabs.on('found-in-page', (result) => {
      broadcast(shell, 'find:result', result)
    })
    shell.tabs.on('page-ready', (payload: { url: string; title: string }) => {
      if (shell.kind !== 'normal') return
      void (async () => {
        const wc = shell.tabs.activeWebContents()
        if (!wc || wc.isDestroyed()) return
        try {
          const scan = (await wc.executeJavaScript(LOGIN_SCAN)) as {
            hasLogin?: boolean
            username?: string
            hasPasswordValue?: boolean
          }
          if (!scan?.hasLogin) return
          const saved = await passwords.findForUrl(payload.url)
          if (saved.length) {
            broadcast(shell, 'passwords:offer', { kind: 'fill', url: payload.url, entries: saved.map((s) => ({ id: s.id, username: s.username })) })
          } else if (scan.hasPasswordValue) {
            broadcast(shell, 'passwords:offer', { kind: 'save', url: payload.url, username: scan.username || '' })
          }
        } catch {
          /* ignore */
        }
      })()
    })

    shell.window.on('closed', async () => {
      if (shell.kind === 'normal') {
        const snap = shell.tabs.snapshot()
        const only = snap.length <= 1
        await saveSessionNow({
          tabs: snap.filter((t) => shouldPersistUrl(t.url, only)),
          closed: shell.tabs.closed
        })
      }
      shell.tabs.dispose()
      const i = windows.indexOf(shell)
      if (i >= 0) windows.splice(i, 1)
      await brain?.disconnect()
      for (const s of subagents) await s.disconnect()
      subagents.splice(0, subagents.length)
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
      get automationMode() {
        return runAutomation
      },
      setAutomationMode: (m: AutomationMode) => {
        runAutomation = m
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
        shell.layout.setAgentDriving(false)
        restackShell(shell)
      },
      enqueueOrRun,
      clearQueue,
      removeQueued,
      moveQueued,
      drainQueue,
      get queue() {
        return promptQueue
      },
      setMeetingStarted: (n: number) => {
        meetingStartedAt = n
      }
    }

    shell.tabs.setZoomFactor(settings.zoomFactor)
    shell.tabs.setSearchEngine(settings.searchEngine, settings.searchEngineCustom)
    const firstNormal = kind === 'normal' && windows.filter((w) => w.kind === 'normal').length === 1
    if (firstNormal) {
      const snap = await loadSession()
      shell.tabs.closed = snap.closed
      const only = snap.tabs.length <= 1
      const tabs = snap.tabs.filter((t) => shouldPersistUrl(t.url, only))
      if (tabs.length) shell.tabs.restore(tabs)
      else shell.tabs.create()
    } else {
      shell.tabs.create()
    }
    for (const url of pendingOpenUrls.splice(0)) shell.tabs.create(url)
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
    automationMode: AutomationMode
    setAutomationMode: (m: AutomationMode) => void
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
      automationMode?: AutomationMode
      taskLabel?: string
    }) => Promise<void>
    clearQueue: () => Promise<void>
    removeQueued: (queueId: string) => Promise<void>
    moveQueued: (queueId: string, direction: 'up' | 'down') => Promise<void>
    drainQueue: () => Promise<void>
    setMeetingStarted: (n: number) => void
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
  ipcMain.handle('tabs:openSettings', (_e, section?: string) => focused().tabs.openSettings(section))
  ipcMain.handle('tabs:openTable', (_e, file: string) => focused().tabs.openTable(file))
  ipcMain.handle('tabs:openDeck', (_e, file: string) => focused().tabs.openDeck(file))
  ipcMain.handle('tabs:findInPage', (_e, text: string, options?: { findNext?: boolean; forward?: boolean }) =>
    focused().tabs.findInPage(text, options)
  )
  ipcMain.handle('tabs:stopFindInPage', () => focused().tabs.stopFindInPage())
  ipcMain.handle('tabs:print', () => focused().tabs.print())
  ipcMain.handle('tabs:pin', (_e, id: string) => focused().tabs.pin(id))
  ipcMain.handle('tabs:mute', (_e, id: string) => focused().tabs.mute(id))
  ipcMain.handle('tabs:duplicate', (_e, id: string) => focused().tabs.duplicate(id))
  ipcMain.handle('tabs:reopen', () => focused().tabs.reopenClosed())
  ipcMain.handle('tabs:tabMenu', (_e, id: string) => focused().tabs.showTabMenu(id))
  ipcMain.handle('tabs:home', () => focused().tabs.home())

  ipcMain.handle('bookmarks:list', () => bookmarks.list())
  ipcMain.handle('bookmarks:folders', () => bookmarks.folders())
  ipcMain.handle('bookmarks:add', (_e, input: { title: string; url: string; folder?: string }) => bookmarks.add(input))
  ipcMain.handle('bookmarks:remove', (_e, id: string) => bookmarks.remove(id))
  ipcMain.handle('bookmarks:toggle', async (_e, input: { title: string; url: string; folder?: string }) => {
    const existing = await bookmarks.findByUrl(input.url)
    if (existing) {
      await bookmarks.remove(existing.id)
      return { bookmarked: false }
    }
    await bookmarks.add(input)
    return { bookmarked: true }
  })
  ipcMain.handle('bookmarks:move', (_e, id: string, folder: string) => bookmarks.move(id, folder))
  ipcMain.handle('bookmarks:renameFolder', (_e, from: string, to: string) => bookmarks.renameFolder(from, to))
  ipcMain.handle('visits:list', (_e, q?: string) => (q ? visits.query({ q }) : visits.list()))
  ipcMain.handle('visits:clear', () => visits.clear())
  ipcMain.handle('visits:delete', (_e, id: string) => visits.remove(id))
  ipcMain.handle('visits:clearSince', (_e, since: number) => visits.clearSince(since))
  ipcMain.handle('omnibox:suggest', async (_e, q: string) => {
    const [b, v] = await Promise.all([bookmarks.suggest(q, 6), visits.suggest(q, 6)])
    return { bookmarks: b, visits: v }
  })
  ipcMain.handle('downloads:show', (_e, path: string) => showDownload(path))
  ipcMain.handle('downloads:retry', (_e, url: string) => focused().tabs.create(url))
  ipcMain.handle('downloads:list', () => downloadsLog.list())
  ipcMain.handle('downloads:pause', (_e, id: string) => pauseDownload(id))
  ipcMain.handle('downloads:resume', (_e, id: string) => resumeDownload(id))
  ipcMain.handle('downloads:cancel', (_e, id: string) => cancelDownload(id))
  ipcMain.handle('downloads:clear', () => downloadsLog.clear())

  ipcMain.handle('passwords:list', () => passwords.list())
  ipcMain.handle('passwords:save', (_e, input: { url: string; username: string; password: string }) =>
    passwords.save(input)
  )
  ipcMain.handle('passwords:remove', (_e, id: string) => passwords.remove(id))
  ipcMain.handle('passwords:fill', async (_e, id: string) => {
    const sh = focused()
    const page = sh.tabs.getActive()
    if (!page) return false
    const all = await passwords.findForUrl(page.url)
    const row = all.find((r) => r.id === id)
    const wc = sh.tabs.activeWebContents()
    if (!row || !wc) return false
    await wc.executeJavaScript(loginFillScript(row.username, row.password), true)
    return true
  })
  ipcMain.handle('passwords:capture', async () => {
    const sh = focused()
    const wc = sh.tabs.activeWebContents()
    const page = sh.tabs.getActive()
    if (!wc || !page) return false
    const creds = (await wc.executeJavaScript(LOGIN_CAPTURE, true)) as { username?: string; password?: string }
    if (!creds?.password) return false
    await passwords.save({ url: page.url, username: creds.username || '', password: creds.password })
    return true
  })
  ipcMain.handle('passwords:dismiss', () => true)
  ipcMain.handle('passwords:reveal', async (_e, id: string) => {
    const secret = await passwords.reveal(id)
    clipboard.writeText(secret)
    return secret
  })
  ipcMain.handle('passwords:generate', () => passwords.generate())
  ipcMain.handle('passwords:importCsv', async () => {
    const file = await pickTextFile('Import password CSV', ['csv', 'txt'])
    if (!file) return 0
    const { readFile } = await import('node:fs/promises')
    const text = await readFile(file, 'utf8')
    return passwords.importCsv(text)
  })
  ipcMain.handle('privacy:clear', async (_e, opts: { visits?: boolean; cache?: boolean; cookies?: boolean; passwords?: boolean; downloads?: boolean }) => {
    const sh = focused()
    const sess = sh.kind === 'normal' ? sh.session : browsingSession()
    if (opts.visits) await visits.clear()
    if (opts.downloads) await downloadsLog.clear()
    if (opts.passwords) {
      for (const row of await passwords.list()) await passwords.remove(row.id)
    }
    if (opts.cache) await sess.clearCache()
    if (opts.cookies) await sess.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb'] })
    return true
  })
  ipcMain.handle('privacy:clearSiteCookies', async () => {
    const sh = focused()
    const page = sh.tabs.getActive()
    if (!page) return 0
    let host = ''
    try {
      host = new URL(page.url).hostname
    } catch {
      return 0
    }
    const cookies = await sh.session.cookies.get({ domain: host })
    for (const c of cookies) {
      const url = `${c.secure ? 'https' : 'http'}://${(c.domain || host).replace(/^\./, '')}${c.path || '/'}`
      try {
        await sh.session.cookies.remove(url, c.name)
      } catch {
        /* ignore */
      }
    }
    return cookies.length
  })
  ipcMain.handle('app:setDefaultBrowser', async () => {
    const okHttp = app.setAsDefaultProtocolClient('http')
    const okHttps = app.setAsDefaultProtocolClient('https')
    return okHttp && okHttps
  })
  ipcMain.handle('app:checkUpdates', async () => {
    const res = await fetch('https://api.github.com/repos/blockintelligence/jackfruitbrowser/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'JackfruitBrowser' }
    })
    if (!res.ok) return { error: `GitHub ${res.status}` }
    const json = (await res.json()) as { tag_name?: string; html_url?: string; name?: string }
    return { tag: json.tag_name || json.name, url: json.html_url }
  })
  ipcMain.handle('app:openUrl', (_e, url: string) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url)
  })

  ipcMain.handle('workspace:list', () => workspace.list())
  ipcMain.handle('workspace:read', (_e, path: string) => workspace.read(path))
  ipcMain.handle('workspace:open', (_e, path: string) => {
    if (path.endsWith('.csv')) focused().tabs.openTable(path)
    else if (path.endsWith('.md')) focused().tabs.openDeck(path)
    else void workspace.openExternal(path)
    return true
  })
  ipcMain.handle('workspace:reveal', async (_e, path: string) => {
    showDownload(workspace.abs(path))
    return true
  })
  ipcMain.handle('memory:list', () => durable.list())
  ipcMain.handle('memory:read', (_e, path: string) => durable.read(path))

  ipcMain.handle('routines:list', () => settings.routines)
  ipcMain.handle('routines:save', async (_e, routine: AppSettings['routines'][number]) => {
    const idx = settings.routines.findIndex((r) => r.id === routine.id)
    if (idx >= 0) settings.routines[idx] = routine
    else settings.routines.push(routine)
    await saveSettings(settings)
    return settings.routines
  })
  ipcMain.handle('routines:delete', async (_e, id: string) => {
    settings.routines = settings.routines.filter((r) => r.id !== id)
    await saveSettings(settings)
    return settings.routines
  })

  ipcMain.handle('companions:list', () => ({
    companions: settings.companions,
    activeCompanionId: settings.activeCompanionId
  }))
  ipcMain.handle('companions:create', async (_e, name: string) => {
    const id = randomUUID()
    const profile = {
      id,
      name: name.trim() || 'Companion',
      skills: settings.skills.map((s) => ({ ...s }))
    }
    settings.companions.push(profile)
    await saveSettings(settings)
    return settings.companions
  })
  ipcMain.handle('companions:switch', async (_e, id: string) => {
    const next = settings.companions.find((c) => c.id === id)
    if (!next) return settings.activeCompanionId
    const current = settings.companions.find((c) => c.id === settings.activeCompanionId)
    if (current) current.skills = settings.skills
    settings.activeCompanionId = next.id
    settings.skills = next.skills?.length ? next.skills : settings.skills
    durable = DurableMemory.forCompanion(next.id)
    await durable.ensure()
    await saveSettings(settings)
    await ctx().connectBrain()
    await ctx().startNewChat()
    return next.id
  })

  ipcMain.handle('mcpServers:list', () => settings.extraMcpServers)
  ipcMain.handle('mcpServers:save', async (_e, servers: ExtraMcpServer[]) => {
    settings.extraMcpServers = Array.isArray(servers) ? servers : []
    await saveSettings(settings)
    if (ctx().brain) await ctx().connectBrain()
    return settings.extraMcpServers
  })

  ipcMain.handle('import:browsers', async () => {
    const result = await importFromBrowsers({
      bookmarks,
      visits,
      session: focused().kind === 'normal' ? focused().session : undefined
    })
    await ctx().pushState()
    return result
  })
  ipcMain.handle('import:file', async () => {
    const file = await pickImportFile()
    if (!file) return { bookmarks: 0, visits: 0, cookies: 0, warnings: ['Cancelled'] }
    const result = await importFromBrowsers({ bookmarks, visits, filePath: file })
    await ctx().pushState()
    return result
  })
  ipcMain.handle('import:cookiesTxt', async () => {
    const file = await pickTextFile('Import Netscape cookies.txt', ['txt', 'cookies'])
    if (!file) return { cookies: 0, warnings: ['Cancelled'] }
    const sh = focused()
    const n = await importNetscapeCookies(sh.kind === 'normal' ? sh.session : browsingSession(), file)
    return { cookies: n, warnings: n ? [] : ['No cookies imported'] }
  })

  ipcMain.handle('extensions:list', () => listLoadedExtensions())
  ipcMain.handle('extensions:load', async () => {
    const rec = await loadUnpackedExtension(focused().session)
    if (rec && !settings.extensionPaths.includes(rec.path)) {
      settings.extensionPaths.push(rec.path)
      await saveSettings(settings)
    }
    return rec
  })
  ipcMain.handle('extensions:loadChrome', async () => {
    const dir = await pickChromeExtensionDir()
    if (!dir) return null
    const rec = await loadUnpackedExtension(focused().session, dir)
    if (rec && !settings.extensionPaths.includes(rec.path)) {
      settings.extensionPaths.push(rec.path)
      await saveSettings(settings)
    }
    return rec
  })
  ipcMain.handle('extensions:unload', async (_e, id: string) => {
    await unloadExtension(focused().session, id)
    return listLoadedExtensions()
  })

  ipcMain.handle('meetings:start', async () => {
    const startedAt = Date.now()
    ctx().setMeetingStarted(startedAt)
    await ctx().pushState()
    return startedAt
  })
  ipcMain.handle(
    'meetings:stop',
    async (
      _e,
      payload: { transcript: string; title?: string; startedAt: number; audioBase64?: string }
    ) => {
      let audioPath: string | undefined
      if (payload.audioBase64) {
        const stamp = new Date(payload.startedAt).toISOString().replace(/[:.]/g, '-').slice(0, 19)
        audioPath = await workspace.writeBuffer(
          `meetings/${stamp}.webm`,
          Buffer.from(payload.audioBase64, 'base64')
        )
      }
      const path = await writeMeetingNote(workspace, { ...payload, audioPath })
      ctx().setMeetingStarted(0)
      await ctx().pushState()
      return path
    }
  )

  ipcMain.handle('hud:takeOver', async () => {
    const c = ctx()
    await c.brain?.cancel()
    c.setBusy(false)
    c.failTask()
    focused().tabs.detachDebugger()
    focused().layout.setAgentDriving(false)
    restackShell(focused())
    await c.pushState()
  })
  ipcMain.handle('hud:openJack', async () => {
    focused().layout.setOpen(true)
    await ctx().pushState()
  })
  ipcMain.handle('hud:stop', async () => {
    const c = ctx()
    await c.brain?.cancel()
    c.setBusy(false)
    c.setStatusChip('')
    c.failTask()
    focused().tabs.detachDebugger()
    focused().layout.setAgentDriving(false)
    restackShell(focused())
    await c.pushState()
    await c.drainQueue()
  })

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
      kind: shell.kind,
      agentDriving: shell.layout.agentDriving,
      theme: settings.theme
    })
    return next
  })
  ipcMain.handle('layout:getCompanionWidth', () => focused().layout.companionWidth)
  ipcMain.handle('layout:setChromeOverlay', (_e, open: boolean) => {
    const shell = focused()
    const next = shell.layout.setChromeOverlay(open)
    restackShell(shell)
    return next
  })
  ipcMain.handle('layout:setHudExpanded', (_e, open: boolean) => {
    const shell = focused()
    const next = shell.layout.setHudExpanded(open)
    restackShell(shell)
    return next
  })
  ipcMain.handle('layout:focusChrome', () => {
    const shell = focused()
    if (!shell.chrome.webContents.isDestroyed()) shell.chrome.webContents.focus()
  })

  ipcMain.handle('settings:get', () => settings)
  ipcMain.handle('settings:set', async (_e, next: AppSettings['brain']) => {
    settings.brain = { ...settings.brain, ...next }
    await saveSettings(settings)
    await ctx().pushState()
    return settings
  })
  ipcMain.handle('settings:patch', async (_e, patch: Partial<AppSettings>) => {
    if (patch.theme === 'light' || patch.theme === 'dark') {
      settings.theme = patch.theme
      broadcastTheme()
    }
    if (patch.searchEngine === 'google' || patch.searchEngine === 'ddg' || patch.searchEngine === 'bing' || patch.searchEngine === 'custom') {
      settings.searchEngine = patch.searchEngine
    }
    if (typeof patch.searchEngineCustom === 'string') settings.searchEngineCustom = patch.searchEngineCustom
    if (patch.automationDefault === 'permissioned' || patch.automationDefault === 'complete') {
      settings.automationDefault = patch.automationDefault
      ctx().setAutomationMode(patch.automationDefault)
    }
    if (patch.automationHosts && typeof patch.automationHosts === 'object') {
      settings.automationHosts = { ...settings.automationHosts, ...patch.automationHosts }
    }
    for (const w of windows) w.tabs.setSearchEngine(settings.searchEngine, settings.searchEngineCustom)
    await saveSettings(settings)
    await ctx().pushState()
    return {
      theme: settings.theme,
      searchEngine: settings.searchEngine,
      automationDefault: settings.automationDefault,
      automationHosts: settings.automationHosts
    }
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
  ipcMain.handle('companion:setAutomationMode', async (_e, next: AutomationMode) => {
    if (next !== 'complete' && next !== 'permissioned') return
    settings.automationDefault = next
    const c = ctx()
    c.setAutomationMode(next)
    await saveSettings(settings)
    await c.pushState()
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
            automationMode?: AutomationMode
          }
    ) => {
      const text = typeof payload === 'string' ? payload : payload?.text || ''
      const attachments = typeof payload === 'string' ? undefined : payload?.attachments
      const automationMode = typeof payload === 'string' ? undefined : payload?.automationMode
      if (automationMode === 'complete' || automationMode === 'permissioned') {
        ctx().setAutomationMode(automationMode)
      }
      await ctx().enqueueOrRun({ text, attachments, automationMode })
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
    if (skillId === 'page-watch') {
      const url = focused().tabs.getActive()?.url
      const msg = await watchPage(url, 'Page watch')
      ctx().messages.push({ id: randomId(), role: 'system', content: msg })
      await ctx().pushState()
    }
    await ctx().enqueueOrRun({
      text,
      mode: skillId === 'briefing' || skillId === 'explain' || skillId === 'summarize' ? 'ask' : 'agent',
      taskLabel: skillId === 'linkedin-research' ? 'LinkedIn research…' : 'Running skill…'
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
            label: 'Reopen Closed Tab',
            accelerator: 'CmdOrCtrl+Shift+T',
            click: () => focused()?.tabs.reopenClosed()
          },
          {
            label: 'Print…',
            accelerator: 'CmdOrCtrl+P',
            click: () => focused()?.tabs.print()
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
          { role: 'paste' },
          { type: 'separator' },
          {
            label: 'Find',
            accelerator: 'CmdOrCtrl+F',
            click: () => {
              const sh = focused()
              if (sh) broadcast(sh, 'chrome:find', null)
            }
          },
          {
            label: 'Bookmark this page',
            accelerator: 'CmdOrCtrl+D',
            click: () => {
              const sh = focused()
              if (sh) broadcast(sh, 'chrome:bookmark', null)
            }
          }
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
          { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => focused()?.tabs.forward() },
          { label: 'Home', accelerator: 'Alt+Home', click: () => focused()?.tabs.home() },
          { type: 'separator' },
          {
            label: 'Bookmarks',
            click: () => {
              const sh = focused()
              if (sh) {
                sh.tabs.openSettings('bookmarks')
              }
            }
          },
          {
            label: 'History',
            accelerator: 'CmdOrCtrl+Y',
            click: () => focused()?.tabs.openSettings('visits')
          },
          {
            label: 'Downloads',
            click: () => focused()?.tabs.openSettings('downloads')
          }
        ]
      }
    ])
  )

  app.on('browser-window-focus', () => {
    globalShortcut.register('CmdOrCtrl+L', () => {
      const sh = focused()
      if (sh) broadcast(sh, 'chrome:focusOmnibox', null)
    })
    globalShortcut.register('CmdOrCtrl+F', () => {
      const sh = focused()
      if (sh) broadcast(sh, 'chrome:find', null)
    })
    globalShortcut.register('CmdOrCtrl+P', () => focused()?.tabs.print())
    globalShortcut.register('CmdOrCtrl+D', () => {
      const sh = focused()
      if (sh) broadcast(sh, 'chrome:bookmark', null)
    })
    globalShortcut.register('CmdOrCtrl+Shift+T', () => focused()?.tabs.reopenClosed())
    globalShortcut.register('CmdOrCtrl+Y', () => focused()?.tabs.openSettings('visits'))
  })
  app.on('browser-window-blur', () => globalShortcut.unregisterAll())

  const persistSession = browsingSession()
  if (settings.extensionPaths.length) {
    try {
      await restoreExtensions(persistSession, settings.extensionPaths)
    } catch {
      /* ignore */
    }
  }

  const routines = new RoutineScheduler(
    () => settings,
    () => saveSettings(settings),
    (alert) => {
      const sh = focused()
      if (sh) {
        broadcast(sh, 'routines:alert', alert)
        sh.tabs.create(alert.url)
      }
    },
    snapshotWatch
  )
  routines.start()

  const openIncoming = (url: string): void => {
    if (!url) return
    const sh = windows.find((w) => w.kind === 'normal')
    if (sh) sh.tabs.create(url)
    else pendingOpenUrls.push(url)
  }
  app.on('open-url', (event, url) => {
    event.preventDefault()
    openIncoming(url)
  })
  app.on('open-file', (event, file) => {
    event.preventDefault()
    openIncoming(file.startsWith('/') || file.includes(':\\') ? `file://${file}` : file)
  })
  for (const arg of process.argv.slice(1)) {
    if (/^https?:/i.test(arg) || arg.endsWith('.html')) pendingOpenUrls.push(arg)
  }

  await openWindow('normal')
  broadcastTheme()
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
