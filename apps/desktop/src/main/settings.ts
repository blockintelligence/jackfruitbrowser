import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { BrainSettings } from '@jackfruit/providers'
import type { SearchEngineId } from './search-url.js'
import {
  DEFAULT_AUTOMATION_HOSTS,
  type AutomationMode,
  type HostAutomationPolicy
} from './automation-policy.js'

export type { AutomationMode, HostAutomationPolicy }

export type ShieldsMode = 'standard' | 'aggressive'
export type ThemeName = 'dark' | 'light'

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

export interface ExtraMcpServer {
  name: string
  command: string
  args: string[]
  env?: Array<{ name: string; value: string }>
}

export interface CompanionProfile {
  id: string
  name: string
  skills: SkillSetting[]
}

export interface PageWatchRoutine {
  id: string
  name: string
  url: string
  enabled: boolean
  intervalMs: number
  lastHash?: string
  lastCheckedAt?: number
}

export interface AppSettings {
  brain: BrainSettings
  companionOpen: boolean
  companionWidth: number
  shields: ShieldsSettings
  zoomFactor: number
  skills: SkillSetting[]
  theme: ThemeName
  extraMcpServers: ExtraMcpServer[]
  companions: CompanionProfile[]
  activeCompanionId: string
  routines: PageWatchRoutine[]
  extensionPaths: string[]
  searchEngine: SearchEngineId
  searchEngineCustom: string
  automationDefault: AutomationMode
  automationHosts: Record<string, HostAutomationPolicy>
}

export const DEFAULT_SKILLS: SkillSetting[] = [
  {
    id: 'briefing',
    name: 'Weekly briefing',
    prompt:
      'Write a weekly briefing from this page and memory (ICP, projects). Outcome: a markdown brief I can paste to Slack - what changed, who matters, what to do next.'
  },
  {
    id: 'extract-sheet',
    name: 'Extract to sheet',
    prompt:
      'Extract the leads or table on this page. Write a markdown summary, then a CSV in the workspace with useful columns, and open it as a table. Skip junk nav rows.'
  },
  {
    id: 'jd-screen',
    name: 'Screen vs JD',
    prompt:
      'Screen this candidate or company page against the job description in memory (projects/ or USER.md). Table: fit, gaps, score, suggested next step.'
  },
  {
    id: 'page-watch',
    name: 'Watch this page',
    prompt:
      'Set up a page-watch routine on the current URL so I get alerted when the content changes (for example new applications). Confirm the URL and check interval, then call the tools or tell me it is scheduled.'
  },
  {
    id: 'linkedin-research',
    name: 'LinkedIn research',
    prompt:
      'LinkedIn research on the live tab (user is already logged in). Search people or companies as asked. Open up to N profiles (ask N if missing). Extract name, role, company, profile URL into a workspace CSV. Add a draft_first_line column with a short personal note — never click Connect, Follow, Message, InMail, or Send; those always need ApprovalHub. If a login, captcha, or challenge wall appears, stop and tell me to take over. Finish by writing the CSV and opening the table tab. Prefer extract/snapshot/scroll over blasting clicks.'
  },
  {
    id: 'inbox-draft',
    name: 'Inbox draft',
    prompt:
      'This looks like an inbox (Gmail-shaped is fine). Scan the visible list. Write a workspace CSV of subject, from, snippet, and a draft_reply column. Never click Send. If sending is needed later, request approval first. End by opening the table.'
  }
]

const JACK: CompanionProfile = {
  id: 'jack',
  name: 'Jack',
  skills: DEFAULT_SKILLS.map((s) => ({ ...s }))
}

const defaults = (): AppSettings => ({
  companionOpen: false,
  companionWidth: 380,
  zoomFactor: 1,
  theme: 'dark',
  skills: DEFAULT_SKILLS.map((s) => ({ ...s })),
  extraMcpServers: [],
  companions: [{ ...JACK, skills: DEFAULT_SKILLS.map((s) => ({ ...s })) }],
  activeCompanionId: 'jack',
  routines: [],
  extensionPaths: [],
  searchEngine: 'google',
  searchEngineCustom: '',
  automationDefault: 'permissioned',
  automationHosts: { ...DEFAULT_AUTOMATION_HOSTS },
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

const LEGACY_SKILL_IDS = new Set(['summarize', 'extract', 'translate', 'explain'])

function withDefaultSkills(existing: SkillSetting[], defaults: SkillSetting[]): SkillSetting[] {
  const have = new Set(existing.map((s) => s.id))
  return [...existing, ...defaults.filter((s) => !have.has(s.id))]
}

export async function loadSettings(): Promise<AppSettings> {
  const file = join(app.getPath('userData'), 'settings.json')
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as Partial<AppSettings>
    const base = defaults()
    let skills = Array.isArray(raw.skills) && raw.skills.length ? raw.skills : base.skills
    const onlyLegacy = skills.length && skills.every((s) => LEGACY_SKILL_IDS.has(s.id))
    if (onlyLegacy) skills = base.skills
    else skills = withDefaultSkills(skills, base.skills)
    const companions =
      Array.isArray(raw.companions) && raw.companions.length
        ? raw.companions.map((c) => ({
            id: c.id || 'jack',
            name: c.name || 'Jack',
            skills: withDefaultSkills(
              Array.isArray(c.skills) && c.skills.length ? c.skills : skills,
              base.skills
            )
          }))
        : [{ id: 'jack', name: 'Jack', skills }]
    const activeCompanionId = raw.activeCompanionId || companions[0].id
    const active = companions.find((c) => c.id === activeCompanionId) || companions[0]
    return {
      ...base,
      ...raw,
      companionOpen: raw.companionOpen ?? false,
      companionWidth: typeof raw.companionWidth === 'number' ? raw.companionWidth : 380,
      zoomFactor: typeof raw.zoomFactor === 'number' ? raw.zoomFactor : 1,
      theme: raw.theme === 'light' ? 'light' : 'dark',
      skills: active.skills?.length ? active.skills : skills,
      extraMcpServers: Array.isArray(raw.extraMcpServers) ? raw.extraMcpServers : [],
      companions,
      activeCompanionId: active.id,
      routines: Array.isArray(raw.routines) ? raw.routines : [],
      extensionPaths: Array.isArray(raw.extensionPaths) ? raw.extensionPaths : [],
      searchEngine:
        raw.searchEngine === 'ddg' || raw.searchEngine === 'bing' || raw.searchEngine === 'custom'
          ? raw.searchEngine
          : 'google',
      searchEngineCustom: typeof raw.searchEngineCustom === 'string' ? raw.searchEngineCustom : '',
      automationDefault: raw.automationDefault === 'complete' ? 'complete' : 'permissioned',
      automationHosts: { ...DEFAULT_AUTOMATION_HOSTS, ...(raw.automationHosts || {}) },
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
  const idx = settings.companions.findIndex((c) => c.id === settings.activeCompanionId)
  if (idx >= 0) settings.companions[idx] = { ...settings.companions[idx], skills: settings.skills }
  await writeFile(join(dir, 'settings.json'), JSON.stringify(settings, null, 2), 'utf8')
}
