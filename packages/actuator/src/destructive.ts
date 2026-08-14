const PAYMENT_RE =
  /checkout|payment|pay\b|billing|purchase|cart\/pay|stripe|paypal|adyen/i

const DESTRUCTIVE_NAME_RE =
  /submit|pay|purchase|buy now|place order|delete|remove|confirm|send|transfer|sign away|unsubscribe/i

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
