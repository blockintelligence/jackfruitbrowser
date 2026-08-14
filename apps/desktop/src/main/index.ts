import { app } from 'electron'
import { boot } from './app.js'

app.setName('Jackfruit Browser')
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.whenReady().then(() => boot())
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
