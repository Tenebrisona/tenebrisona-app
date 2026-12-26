/** The phone of a player: a browser of its own, in another process, that knows only the link. See phone.mjs. */
const { app, BrowserWindow } = require('electron')

// Several of them may be open, one over the other, and each one is a screen of its own
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')

app.whenReady().then(() => {
  const window = new BrowserWindow({ width: 390, height: 844, show: false, webPreferences: { sandbox: true } })
  // Not the switch that mutes the browser, which would never count the page as one that plays
  window.webContents.setAudioMuted(true)
  // A window that was never shown draws nothing. This way it does not take the focus from whoever uses the computer
  window.showInactive()
  // The screen goes off with a hidden window: the browser throttles the page as in a pocket
  window.webContents.on('console-message', ({ message }) => {
    if (message === 'phone:screen-off') window.hide()
    if (message === 'phone:screen-on') window.showInactive()
  })
  // Whether the browser counts the page as one that plays something, which is what keeps it awake
  setInterval(() => {
    void window.webContents.executeJavaScript(`window.isAudible = ${window.webContents.isCurrentlyAudible()}`).catch(() => {})
  }, 500)
  void window.loadURL('data:text/html,phone')
})
