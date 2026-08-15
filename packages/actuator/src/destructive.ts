const PAYMENT_RE =
  /checkout|payment|pay\b|billing|purchase|cart\/pay|stripe|paypal|adyen/i

const DESTRUCTIVE_NAME_RE =
  /submit|pay|purchase|buy now|place order|delete|remove|confirm|send|transfer|sign away|unsubscribe/i

const OUTBOUND_NAME_RE =
  /\b(connect|follow|unfollow|message|inmail|invite|send(?:\s+(?:message|inmail|invite))?)\b/i

const DELETE_NAME_RE = /\b(delete|remove|unsubscribe|sign away|transfer)\b/i

const PASSWORD_NAME_RE = /password|passcode|current password|new password/i

const CHECKPOINT_RE =
  /captcha|challenge|checkpoint|authwall|login|signin|sign-in|verify.?you.?are.?human|security.?check|denied.?access/i

const SOCIAL_HOST_RE =
  /(^|\.)(linkedin|x|twitter|facebook|instagram|tiktok)\.com$/i

export function isPaymentUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return PAYMENT_RE.test(`${u.hostname}${u.pathname}`)
  } catch {
    return PAYMENT_RE.test(url)
  }
}

export function isDestructiveName(name: string, role?: string): boolean {
  if (DESTRUCTIVE_NAME_RE.test(name)) return true
  if (role === 'button' && /submit/i.test(name)) return true
  return false
}

export function isFileInputRole(role: string, name: string): boolean {
  return role === 'button' && /choose file|browse|upload|attach/i.test(name)
}

export function isOutboundName(name: string, role?: string): boolean {
  const blob = `${role || ''} ${name}`
  return OUTBOUND_NAME_RE.test(blob)
}

export function isDeleteName(name: string): boolean {
  return DELETE_NAME_RE.test(name)
}

export function isPasswordField(name: string, role?: string): boolean {
  if (PASSWORD_NAME_RE.test(name)) return true
  return role === 'textbox' && /password/i.test(name)
}

export function isCheckpointUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return CHECKPOINT_RE.test(`${u.hostname}${u.pathname}${u.search}`)
  } catch {
    return CHECKPOINT_RE.test(url)
  }
}

export function isSocialHost(urlOrHost: string): boolean {
  let host = urlOrHost
  try {
    if (urlOrHost.includes('://')) host = new URL(urlOrHost).hostname
  } catch {
    host = urlOrHost
  }
  return SOCIAL_HOST_RE.test(host.replace(/^www\./, ''))
}

/** Payment, passwords, uploads, deletes — always prompt in both modes. */
export function isAlwaysPromptAction(name: string, role?: string, url?: string): boolean {
  if (url && isPaymentUrl(url)) return true
  if (isPasswordField(name, role)) return true
  if (isFileInputRole(role || '', name)) return true
  if (isDeleteName(name)) return true
  return false
}
