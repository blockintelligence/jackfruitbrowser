import { session as electronSession, dialog, type Session } from 'electron'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface LoadedExtension {
  id: string
  name: string
  path: string
}

const loaded = new Map<string, LoadedExtension>()

export async function loadUnpackedExtension(sess: Session, dir?: string): Promise<LoadedExtension | null> {
  let path = dir
  if (!path) {
    const picked = await dialog.showOpenDialog({
      title: 'Load unpacked Chromium extension',
      properties: ['openDirectory']
    })
    if (picked.canceled) return null
    path = picked.filePaths[0]
  }
  if (!path) return null
  try {
    const ext = await sess.loadExtension(path)
    const rec: LoadedExtension = { id: ext.id, name: ext.name || path, path }
    loaded.set(path, rec)
    return rec
  } catch (err) {
    throw new Error(
      `Could not load extension (${err instanceof Error ? err.message : String(err)}). Electron does not implement every Chrome extension API.`
    )
  }
}

export async function restoreExtensions(sess: Session, paths: string[]): Promise<LoadedExtension[]> {
  const out: LoadedExtension[] = []
  for (const p of paths) {
    try {
      const rec = await loadUnpackedExtension(sess, p)
      if (rec) out.push(rec)
    } catch {
      /* missing folder */
    }
  }
  return out
}

export function listLoadedExtensions(): LoadedExtension[] {
  return [...loaded.values()]
}

export async function unloadExtension(sess: Session, id: string): Promise<void> {
  try {
    sess.removeExtension(id)
  } catch {
    /* ignore */
  }
  for (const [path, rec] of loaded) {
    if (rec.id === id) loaded.delete(path)
  }
}

export function persistSession(): Session {
  return electronSession.fromPartition('persist:jackfruit')
}

export function chromeExtensionsRoot(): string {
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library/Application Support/Google/Chrome/Default/Extensions')
  }
  if (process.platform === 'win32') {
    return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData/Local'), 'Google/Chrome/User Data/Default/Extensions')
  }
  return join(homedir(), '.config/google-chrome/Default/Extensions')
}

export async function pickChromeExtensionDir(): Promise<string | null> {
  const picked = await dialog.showOpenDialog({
    title: 'Pick a Chrome extension version folder (manifest.json inside)',
    defaultPath: chromeExtensionsRoot(),
    properties: ['openDirectory']
  })
  return picked.canceled ? null : picked.filePaths[0] || null
}
