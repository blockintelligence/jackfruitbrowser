import {
  isAlwaysPromptAction,
  isCheckpointUrl,
  isDestructiveName,
  isOutboundName,
  isPaymentUrl,
  isSocialHost
} from '@jackfruit/actuator'

export type AutomationMode = 'permissioned' | 'complete'
export type OutboundPolicy = 'prompt' | 'deny'

export interface HostAutomationPolicy {
  mode?: AutomationMode
  outbound?: OutboundPolicy
}

export interface AgentTask {
  id: string
  title: string
  host: string
  mode: AutomationMode
  status: 'running' | 'paused' | 'done' | 'error'
  done: number
  total: number
  currentStep: string
  artifactPath?: string
  nextGated?: string
  conversationId?: string
}

export const DEFAULT_AUTOMATION_HOSTS: Record<string, HostAutomationPolicy> = {
  'linkedin.com': { outbound: 'prompt' },
  'www.linkedin.com': { outbound: 'prompt' }
}

export const COMPLETE_ACTIONS_PER_MINUTE = 18

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}

export function matchHostPolicy(
  host: string,
  hosts: Record<string, HostAutomationPolicy>
): HostAutomationPolicy | undefined {
  const h = host.toLowerCase().replace(/^www\./, '')
  if (hosts[host]) return hosts[host]
  if (hosts[h]) return hosts[h]
  if (hosts[`www.${h}`]) return hosts[`www.${h}`]
  for (const [key, policy] of Object.entries(hosts)) {
    const k = key.toLowerCase().replace(/^\*\./, '').replace(/^www\./, '')
    if (h === k || h.endsWith(`.${k}`)) return policy
  }
  return undefined
}

export function effectiveMode(
  runMode: AutomationMode,
  hostPolicy?: HostAutomationPolicy
): AutomationMode {
  return hostPolicy?.mode ?? runMode
}

export type GateDecision = 'allow' | 'ask' | 'deny'

export function gateAction(opts: {
  runMode: AutomationMode
  url: string
  hosts: Record<string, HostAutomationPolicy>
  name?: string
  role?: string
  kind: 'click' | 'type' | 'navigate' | 'submit'
}): { decision: GateDecision; mode: AutomationMode; reason: string; outbound: boolean } {
  const host = hostnameOf(opts.url)
  const policy = matchHostPolicy(host, opts.hosts)
  const mode = effectiveMode(opts.runMode, policy)
  const name = opts.name || ''
  const role = opts.role
  const outbound = isOutboundName(name, role)

  if (opts.kind === 'navigate' && isCheckpointUrl(opts.url)) {
    return { decision: 'ask', mode: 'permissioned', reason: 'checkpoint', outbound: false }
  }
  if (isPaymentUrl(opts.url) && (opts.kind === 'navigate' || opts.kind === 'submit')) {
    return { decision: 'ask', mode, reason: 'payment', outbound: false }
  }
  if (isAlwaysPromptAction(name, role, opts.url)) {
    return { decision: 'ask', mode, reason: 'always-prompt', outbound }
  }
  if (outbound) {
    const outboundPolicy = policy?.outbound ?? 'prompt'
    if (outboundPolicy === 'deny') {
      return { decision: 'deny', mode, reason: 'outbound-denied', outbound: true }
    }
    return { decision: 'ask', mode, reason: 'outbound', outbound: true }
  }
  const ordinaryDestructive =
    isDestructiveName(name, role) || (opts.kind === 'submit' && isDestructiveName(name, role))
  if (ordinaryDestructive && mode === 'permissioned') {
    return { decision: 'ask', mode, reason: 'permissioned', outbound: false }
  }
  return { decision: 'allow', mode, reason: mode, outbound: false }
}

export function shouldJitter(mode: AutomationMode, url: string): boolean {
  return mode === 'complete' && isSocialHost(url)
}

export class HostRateCap {
  private events = new Map<string, number[]>()

  constructor(private readonly maxPerMinute = COMPLETE_ACTIONS_PER_MINUTE) {}

  reset(host?: string): void {
    if (host) this.events.delete(host)
    else this.events.clear()
  }

  hit(host: string, mode: AutomationMode): boolean {
    if (mode !== 'complete' || !host) return false
    const now = Date.now()
    const windowStart = now - 60_000
    const prev = (this.events.get(host) || []).filter((t) => t > windowStart)
    prev.push(now)
    this.events.set(host, prev)
    return prev.length > this.maxPerMinute
  }
}
