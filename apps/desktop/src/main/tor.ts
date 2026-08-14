import { createConnection } from 'node:net'
import type { Session } from 'electron'

export function probeTor(port = 9050, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = createConnection({ host, port }, () => {
      sock.end()
      resolve(true)
    })
    sock.setTimeout(800)
    sock.on('error', () => resolve(false))
    sock.on('timeout', () => {
      sock.destroy()
      resolve(false)
    })
  })
}

export async function applyTorProxy(ses: Session): Promise<boolean> {
  const ok = await probeTor()
  if (!ok) return false
  await ses.setProxy({ proxyRules: 'socks5://127.0.0.1:9050', proxyBypassRules: '<local>' })
  return true
}
