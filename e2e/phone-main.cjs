/** The phone of a player: a browser of its own, in another process, that knows only the link. See phone.mjs. */
const { app, BrowserWindow } = require('electron')

app.commandLine.appendSwitch('mute-audio')
app.whenReady().then(() => {
  const window = new BrowserWindow({ width: 390, height: 844, show: false, webPreferences: { backgroundThrottling: false, sandbox: true } })
  // A window that was never shown draws nothing. This way it does not take the focus from whoever uses the computer
  window.showInactive()
  void window.loadURL('data:text/html,phone')
})
