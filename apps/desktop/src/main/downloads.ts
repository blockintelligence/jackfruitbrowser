import type { Session } from 'electron'
import { shell } from 'electron'

export function attachDownloads(sess: Session, onEvent: (payload: unknown) => void): void {
  sess.on('will-download', (_event, item) => {
    onEvent({
      type: 'start',
      filename: item.getFilename(),
      url: item.getURL()
    })
    item.on('updated', (_e, state) => {
      onEvent({ type: 'updated', state, filename: item.getFilename(), received: item.getReceivedBytes() })
    })
    item.once('done', (_e, state) => {
      onEvent({ type: 'done', state, filename: item.getFilename(), path: item.getSavePath() })
    })
  })
}

export function openExternal(url: string): void {
  if (/^https?:/i.test(url)) void shell.openExternal(url)
}
