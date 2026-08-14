import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { app, nativeImage } from 'electron'

/** Resolve the Jackfruit mark for dock / window icons (dev + packaged). */
export function resolveAppIconPath(): string | null {
  const candidates = [
    join(process.resourcesPath || '', 'icon.png'),
    join(app.getAppPath(), 'build', 'icon.png'),
    join(app.getAppPath(), 'resources', 'branding', 'jackfruit-browser-logo.png'),
    join(__dirname, '../../build/icon.png'),
    join(__dirname, '../../resources/branding/jackfruit-browser-logo.png')
  ]
  for (const p of candidates) {
    if (p && existsSync(p)) return p
  }
  return null
}

export function applyAppIcon(): void {
  const path = resolveAppIconPath()
  if (!path) return
  const image = nativeImage.createFromPath(path)
  if (image.isEmpty()) return
  if (process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(image)
  }
}

export function windowIconOption(): { icon?: Electron.NativeImage } {
  const path = resolveAppIconPath()
  if (!path) return {}
  const image = nativeImage.createFromPath(path)
  if (image.isEmpty()) return {}
  return { icon: image }
}
