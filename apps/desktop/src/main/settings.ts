import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { BrainSettings } from '@jackfruit/providers'

export type ShieldsMode = 'standard' | 'aggressive'

export interface ShieldsSiteConfig {
  enabled: boolean
}

export interface ShieldsStats {
  blocked: number
  ads: number
  trackers: number
}

export interface ShieldsSettings {
  mode: ShieldsMode
  sites: Record<string, ShieldsSiteConfig>
}

export interface AppSettings {
  brain: BrainSettings
  companionOpen: boolean
  shields: ShieldsSettings
  zoomFactor: number
}

const defaults = (): AppSettings => ({
  companionOpen: false,
  zoomFactor: 1,
  shields: { mode: 'standard', sites: {} },
  brain: {
    kind: 'cursor-acp',
    openaiBaseUrl: 'http://127.0.0.1:11434/v1',
    openaiApiKey: '',
    openaiModel: 'llama3.2',
    acpBinary: '',
    acpArgs: []
  }
})

export async function loadSettings(): Promise<AppSettings> {
  const file = join(app.getPath('userData'), 'settings.json')
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as Partial<AppSettings>
    const base = defaults()
    return {
      ...base,
      ...raw,
      companionOpen: raw.companionOpen ?? false,
      zoomFactor: typeof raw.zoomFactor === 'number' ? raw.zoomFactor : 1,
      brain: { ...base.brain, ...raw.brain },
      shields: { ...base.shields, ...raw.shields, sites: { ...base.shields.sites, ...raw.shields?.sites } }
    }
  } catch {
    return defaults()
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const dir = app.getPath('userData')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'settings.json'), JSON.stringify(settings, null, 2), 'utf8')
}
