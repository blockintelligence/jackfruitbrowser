import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function preloadPath(): string {
  const mjs = join(__dirname, '../preload/index.mjs')
  const js = join(__dirname, '../preload/index.js')
  if (existsSync(mjs)) return mjs
  return js
}
