/** Hosts/paths involved in SSO / OAuth that must not be cookie-stripped or blocked. */
const AUTH_HOST_SUFFIXES = [
  'accounts.google.com',
  'accounts.youtube.com',
  'oauth2.googleapis.com',
  'apis.google.com',
  'www.googleapis.com',
  'ssl.gstatic.com',
  'www.gstatic.com',
  'google.com',
  'www.google.com',
  'linkedin.com',
  'www.linkedin.com',
  'login.linkedin.com',
  'login.microsoftonline.com',
  'login.live.com',
  'login.microsoft.com',
  'appleid.apple.com',
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  'auth0.com',
  'okta.com',
  'onelogin.com',
  'facebook.com',
  'www.facebook.com',
  'apple.com',
  'id.apple.com',
  'twitter.com',
  'x.com',
  'api.twitter.com',
  'amazon.com',
  'www.amazon.com',
  'signin.aws.amazon.com'
]

const AUTH_PATH_HINTS = [
  '/oauth',
  '/o/oauth',
  '/signin',
  '/login',
  '/auth',
  '/sso',
  '/accounts',
  '/checkpoint'
]

export function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function isAuthHost(hostname: string | null | undefined): boolean {
  if (!hostname) return false
  const host = hostname.toLowerCase()
  return AUTH_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
}

export function isAuthUrl(url: string): boolean {
  try {
    const u = new URL(url)
    if (isAuthHost(u.hostname)) return true
    const path = u.pathname.toLowerCase()
    return AUTH_PATH_HINTS.some((hint) => path.includes(hint))
  } catch {
    return false
  }
}

/** True when either the request URL or its referrer is part of an auth flow. */
export function isAuthRelated(url: string, referrer?: string): boolean {
  if (isAuthUrl(url)) return true
  if (referrer && isAuthUrl(referrer)) return true
  return false
}
