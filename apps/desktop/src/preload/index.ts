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
    openSettings: () => ipcRenderer.invoke('tabs:openSettings')
  },
  layout: {
    toggleCompanion: () => ipcRenderer.invoke('layout:toggleCompanion'),
    setCompanionOpen: (open: boolean) => ipcRenderer.invoke('layout:setCompanionOpen', open)
  },
  companion: {
    refresh: () => ipcRenderer.invoke('companion:state'),
    connect: () => ipcRenderer.invoke('companion:connect'),
    send: (text: string) => ipcRenderer.invoke('companion:send', text),
    cancel: () => ipcRenderer.invoke('companion:cancel'),
    setMode: (mode: CompanionMode) => ipcRenderer.invoke('companion:setMode', mode),
    skill: (id: string) => ipcRenderer.invoke('companion:skill', id),
    newChat: () => ipcRenderer.invoke('companion:newChat'),
    openChat: (id: string) => ipcRenderer.invoke('companion:openChat', id)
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
    set: (brain: unknown) => ipcRenderer.invoke('settings:set', brain)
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
