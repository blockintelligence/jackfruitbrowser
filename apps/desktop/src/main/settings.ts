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

export interface SkillSetting {
  id: string
  name: string
  prompt: string
}

export interface AppSettings {
  brain: BrainSettings
  companionOpen: boolean
  companionWidth: number
  shields: ShieldsSettings
  zoomFactor: number
  skills: SkillSetting[]
}

export const DEFAULT_SKILLS: SkillSetting[] = [
  {
    id: 'summarize',
    name: 'Summarize',
    prompt: 'Summarize this page in a few short paragraphs.'
  },
  {
    id: 'extract',
    name: 'Extract',
    prompt: 'Extract the key structured data from this page (names, prices, links, tables).'
  },
  {
    id: 'translate',
    name: 'Translate',
    prompt: 'Translate the main content of this page into English. Keep names intact.'
  },
  {
    id: 'explain',
    name: 'Explain',
    prompt: 'Explain this page in plain language. Define jargon.'
  }
]

const defaults = (): AppSettings => ({
  companionOpen: false,
  companionWidth: 380,
  zoomFactor: 1,
  skills: DEFAULT_SKILLS.map((s) => ({ ...s })),
  shields: { mode: 'standard', sites: {} },
  brain: {
    kind: 'cursor-acp',
    openaiBaseUrl: 'http://127.0.0.1:11434/v1',
    openaiApiKey: '',
    openaiModel: 'llama3.2',
    acpBinary: '',
    acpArgs: [],
    acpModel: 'auto'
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
      companionWidth: typeof raw.companionWidth === 'number' ? raw.companionWidth : 380,
      zoomFactor: typeof raw.zoomFactor === 'number' ? raw.zoomFactor : 1,
      skills: Array.isArray(raw.skills) && raw.skills.length ? raw.skills : base.skills,
      brain: {
        ...base.brain,
        ...raw.brain,
        acpModel: raw.brain?.acpModel || 'auto'
      },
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
