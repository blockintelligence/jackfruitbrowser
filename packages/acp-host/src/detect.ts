import { access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function exists(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK)
    return true
  } catch {
    try {
      await access(path, constants.F_OK)
      return true
    } catch {
      return false
    }
  }
}

function which(cmd: string): Promise<string | null> {
  const bin = process.platform === 'win32' ? 'where' : 'which'
  return execFileAsync(bin, [cmd])
    .then((r) => r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || null)
    .catch(() => null)
}

export async function findCursorAgent(custom?: string): Promise<string | null> {
  const localAppData = process.env.LOCALAPPDATA || ''
  const candidates = [
    custom,
    process.env.JACKFRUIT_ACP_COMMAND,
    await which('agent'),
    await which('cursor-agent'),
    join(homedir(), '.local/bin/agent'),
    join(homedir(), '.local/bin/cursor-agent'),
    localAppData ? join(localAppData, 'cursor-agent', 'agent.exe') : '',
    localAppData ? join(localAppData, 'cursor-agent', 'agent.cmd') : ''
  ].filter((c): c is string => Boolean(c))

  for (const c of candidates) {
    if (await exists(c)) return c
  }
  return null
}

export function installInstructions(): { unix: string; windows: string } {
  return {
    unix: 'curl https://cursor.com/install -fsS | bash',
    windows: "irm 'https://cursor.com/install?win32=true' | iex"
  }
}

export interface AgentStatus {
  binary: string | null
  installed: boolean
  loggedIn: boolean
  raw: string
}

export async function getAgentStatus(binary?: string | null): Promise<AgentStatus> {
  const bin = binary ?? (await findCursorAgent())
  if (!bin) {
    return { binary: null, installed: false, loggedIn: false, raw: '' }
  }
  try {
    const { stdout, stderr } = await execFileAsync(bin, ['status'], { timeout: 15_000 })
    const raw = `${stdout}\n${stderr}`.trim()
    const loggedIn = !/logged out|not logged|unauthenticated|please run .*login/i.test(raw)
    return { binary: bin, installed: true, loggedIn, raw }
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err)
    return { binary: bin, installed: true, loggedIn: false, raw }
  }
}

export async function runAgentLogin(binary: string): Promise<string> {
  const { stdout, stderr } = await execFileAsync(binary, ['login'], { timeout: 120_000 })
  return `${stdout}\n${stderr}`.trim()
}
