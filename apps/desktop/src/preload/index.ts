import { contextBridge, ipcRenderer } from 'electron'

export type CompanionMode = 'ask' | 'plan' | 'agent'

const api = {
  tabs: {
    list: () => ipcRenderer.invoke('tabs:list'),
    create: (url?: string) => ipcRenderer.invoke('tabs:create', url),
    close: (id: string) => ipcRenderer.invoke('tabs:close', id),
    select: (id: string) => ipcRenderer.invoke('tabs:select', id),
    navigate: (url: string) => ipcRenderer.invoke('tabs:navigate', url),
    back: () => ipcRenderer.invoke('tabs:back'),
    forward: () => ipcRenderer.invoke('tabs:forward'),
    reload: () => ipcRenderer.invoke('tabs:reload'),
    closeAgent: () => ipcRenderer.invoke('tabs:closeAgent'),
    openSettings: (section?: string) => ipcRenderer.invoke('tabs:openSettings', section),
    openTable: (file: string) => ipcRenderer.invoke('tabs:openTable', file),
    openDeck: (file: string) => ipcRenderer.invoke('tabs:openDeck', file),
    findInPage: (text: string, options?: { findNext?: boolean; forward?: boolean }) =>
      ipcRenderer.invoke('tabs:findInPage', text, options),
    stopFindInPage: () => ipcRenderer.invoke('tabs:stopFindInPage'),
    print: () => ipcRenderer.invoke('tabs:print'),
    pin: (id: string) => ipcRenderer.invoke('tabs:pin', id),
    mute: (id: string) => ipcRenderer.invoke('tabs:mute', id),
    duplicate: (id: string) => ipcRenderer.invoke('tabs:duplicate', id),
    reopen: () => ipcRenderer.invoke('tabs:reopen'),
    tabMenu: (id: string) => ipcRenderer.invoke('tabs:tabMenu', id),
    home: () => ipcRenderer.invoke('tabs:home')
  },
  bookmarks: {
    list: () => ipcRenderer.invoke('bookmarks:list'),
    add: (input: { title: string; url: string; folder?: string }) => ipcRenderer.invoke('bookmarks:add', input),
    remove: (id: string) => ipcRenderer.invoke('bookmarks:remove', id),
    folders: () => ipcRenderer.invoke('bookmarks:folders'),
    toggle: (input: { title: string; url: string; folder?: string }) => ipcRenderer.invoke('bookmarks:toggle', input),
    move: (id: string, folder: string) => ipcRenderer.invoke('bookmarks:move', id, folder),
    renameFolder: (from: string, to: string) => ipcRenderer.invoke('bookmarks:renameFolder', from, to)
  },
  visits: {
    list: (q?: string) => ipcRenderer.invoke('visits:list', q),
    clear: () => ipcRenderer.invoke('visits:clear'),
    delete: (id: string) => ipcRenderer.invoke('visits:delete', id),
    clearSince: (since: number) => ipcRenderer.invoke('visits:clearSince', since),
    suggest: (q: string) => ipcRenderer.invoke('omnibox:suggest', q)
  },
  downloads: {
    show: (path: string) => ipcRenderer.invoke('downloads:show', path),
    retry: (url: string) => ipcRenderer.invoke('downloads:retry', url),
    list: () => ipcRenderer.invoke('downloads:list'),
    pause: (id: string) => ipcRenderer.invoke('downloads:pause', id),
    resume: (id: string) => ipcRenderer.invoke('downloads:resume', id),
    cancel: (id: string) => ipcRenderer.invoke('downloads:cancel', id),
    clear: () => ipcRenderer.invoke('downloads:clear')
  },
  passwords: {
    list: () => ipcRenderer.invoke('passwords:list'),
    save: (input: { url: string; username: string; password: string }) => ipcRenderer.invoke('passwords:save', input),
    capture: () => ipcRenderer.invoke('passwords:capture'),
    remove: (id: string) => ipcRenderer.invoke('passwords:remove', id),
    fill: (id: string) => ipcRenderer.invoke('passwords:fill', id),
    dismiss: () => ipcRenderer.invoke('passwords:dismiss'),
    reveal: (id: string) => ipcRenderer.invoke('passwords:reveal', id),
    generate: () => ipcRenderer.invoke('passwords:generate'),
    importCsv: () => ipcRenderer.invoke('passwords:importCsv')
  },
  workspace: {
    list: () => ipcRenderer.invoke('workspace:list'),
    read: (path: string) => ipcRenderer.invoke('workspace:read', path),
    open: (path: string) => ipcRenderer.invoke('workspace:open', path),
    reveal: (path: string) => ipcRenderer.invoke('workspace:reveal', path)
  },
  memory: {
    list: () => ipcRenderer.invoke('memory:list'),
    read: (path: string) => ipcRenderer.invoke('memory:read', path)
  },
  routines: {
    list: () => ipcRenderer.invoke('routines:list'),
    save: (routine: unknown) => ipcRenderer.invoke('routines:save', routine),
    delete: (id: string) => ipcRenderer.invoke('routines:delete', id)
  },
  companions: {
    list: () => ipcRenderer.invoke('companions:list'),
    switch: (id: string) => ipcRenderer.invoke('companions:switch', id),
    create: (name: string) => ipcRenderer.invoke('companions:create', name)
  },
  mcpServers: {
    list: () => ipcRenderer.invoke('mcpServers:list'),
    save: (servers: unknown) => ipcRenderer.invoke('mcpServers:save', servers)
  },
  import: {
    browsers: () => ipcRenderer.invoke('import:browsers'),
    file: () => ipcRenderer.invoke('import:file'),
    cookiesTxt: () => ipcRenderer.invoke('import:cookiesTxt')
  },
  extensions: {
    list: () => ipcRenderer.invoke('extensions:list'),
    load: () => ipcRenderer.invoke('extensions:load'),
    loadChrome: () => ipcRenderer.invoke('extensions:loadChrome'),
    unload: (id: string) => ipcRenderer.invoke('extensions:unload', id)
  },
  meetings: {
    start: (title?: string) => ipcRenderer.invoke('meetings:start', title),
    stop: (payload: { transcript: string; title?: string; startedAt: number; audioBase64?: string }) =>
      ipcRenderer.invoke('meetings:stop', payload)
  },
  hud: {
    takeOver: () => ipcRenderer.invoke('hud:takeOver'),
    openJack: () => ipcRenderer.invoke('hud:openJack'),
    stop: () => ipcRenderer.invoke('hud:stop')
  },
  layout: {
    toggleCompanion: () => ipcRenderer.invoke('layout:toggleCompanion'),
    setCompanionOpen: (open: boolean) => ipcRenderer.invoke('layout:setCompanionOpen', open),
    setCompanionWidth: (width: number, persist = true) =>
      ipcRenderer.invoke('layout:setCompanionWidth', width, persist),
    getCompanionWidth: () => ipcRenderer.invoke('layout:getCompanionWidth'),
    setChromeOverlay: (open: boolean) => ipcRenderer.invoke('layout:setChromeOverlay', open),
    setHudExpanded: (open: boolean) => ipcRenderer.invoke('layout:setHudExpanded', open),
    focusChrome: () => ipcRenderer.invoke('layout:focusChrome')
  },
  companion: {
    refresh: () => ipcRenderer.invoke('companion:state'),
    connect: () => ipcRenderer.invoke('companion:connect'),
    send: (
      textOrPayload:
        | string
        | {
            text?: string
            attachments?: Array<{ mimeType?: string; data?: string; name?: string; dataUrl?: string }>
            automationMode?: 'permissioned' | 'complete'
          }
    ) => ipcRenderer.invoke('companion:send', textOrPayload),
    cancel: () => ipcRenderer.invoke('companion:cancel'),
    setMode: (mode: CompanionMode) => ipcRenderer.invoke('companion:setMode', mode),
    setAutomationMode: (mode: 'permissioned' | 'complete') =>
      ipcRenderer.invoke('companion:setAutomationMode', mode),
    setModel: (model: string) => ipcRenderer.invoke('companion:setModel', model),
    skill: (id: string | { id?: string; prompt?: string }) => ipcRenderer.invoke('companion:skill', id),
    newChat: () => ipcRenderer.invoke('companion:newChat'),
    openChat: (id: string) => ipcRenderer.invoke('companion:openChat', id),
    queueClear: () => ipcRenderer.invoke('companion:queueClear'),
    queueRemove: (id: string) => ipcRenderer.invoke('companion:queueRemove', id),
    queueMove: (id: string, direction: 'up' | 'down') =>
      ipcRenderer.invoke('companion:queueMove', id, direction)
  },
  skills: {
    list: () => ipcRenderer.invoke('skills:list'),
    save: (skill: { id: string; name: string; prompt: string }) => ipcRenderer.invoke('skills:save', skill),
    delete: (id: string) => ipcRenderer.invoke('skills:delete', id)
  },
  history: {
    list: () => ipcRenderer.invoke('history:list'),
    open: (id: string) => ipcRenderer.invoke('history:open', id),
    new: () => ipcRenderer.invoke('history:new'),
    delete: (id: string) => ipcRenderer.invoke('history:delete', id),
    clear: () => ipcRenderer.invoke('history:clear')
  },
  zoom: {
    get: () => ipcRenderer.invoke('zoom:get'),
    set: (factor: number) => ipcRenderer.invoke('zoom:set', factor),
    in: () => ipcRenderer.invoke('zoom:in'),
    out: () => ipcRenderer.invoke('zoom:out'),
    reset: () => ipcRenderer.invoke('zoom:reset')
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (brain: unknown) => ipcRenderer.invoke('settings:set', brain),
    patch: (patch: unknown) => ipcRenderer.invoke('settings:patch', patch)
  },
  approvals: {
    resolve: (id: string, allow: boolean) => ipcRenderer.invoke('approvals:resolve', id, allow)
  },
  acp: {
    permission: (requestId: number, optionId: string) => ipcRenderer.invoke('acp:permission', requestId, optionId),
    answerQuestion: (requestId: number, answers: unknown) =>
      ipcRenderer.invoke('acp:answerQuestion', requestId, answers),
    plan: (requestId: number, accepted: boolean) => ipcRenderer.invoke('acp:plan', requestId, accepted)
  },
  mcp: {
    config: () => ipcRenderer.invoke('mcp:config')
  },
  shields: {
    get: () => ipcRenderer.invoke('shields:get'),
    set: (patch: { mode?: 'standard' | 'aggressive'; enabled?: boolean }) =>
      ipcRenderer.invoke('shields:set', patch)
  },
  privacy: {
    clear: (opts: { visits?: boolean; cache?: boolean; cookies?: boolean; passwords?: boolean; downloads?: boolean }) =>
      ipcRenderer.invoke('privacy:clear', opts),
    clearSiteCookies: () => ipcRenderer.invoke('privacy:clearSiteCookies')
  },
  app: {
    setDefaultBrowser: () => ipcRenderer.invoke('app:setDefaultBrowser'),
    checkUpdates: () => ipcRenderer.invoke('app:checkUpdates'),
    openUrl: (url: string) => ipcRenderer.invoke('app:openUrl', url)
  },
  windows: {
    newPrivate: () => ipcRenderer.invoke('windows:newPrivate'),
    newTor: () => ipcRenderer.invoke('windows:newTor')
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close')
  },
  on: (channel: string, cb: (...args: unknown[]) => void) => {
    const listener = (_event: unknown, ...args: unknown[]): void => cb(...args)
    ipcRenderer.on(channel, listener)
    return () => {
      ipcRenderer.removeListener(channel, listener)
    }
  }
}

contextBridge.exposeInMainWorld('jackfruit', api)

export type JackfruitApi = typeof api
