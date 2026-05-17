/** Loaded by Electron before the app, for what the DevTools protocol cannot reach. */
const { basename, join } = require('node:path')
const { app, dialog } = require('electron')

// A minimized window draws no frame, and the opening and the panels wait for frames.
// It comes back without taking the focus from whoever uses the computer.
// Not inside the event, when Windows is still minimizing it.
app.on('browser-window-created', (_event, window) => window.on('minimize', () => setTimeout(() => window.showInactive(), 50)))

// The save window of the system cannot be driven: it answers as if the user had
// chosen this folder and kept the suggested name. The rest of the export is the real one.
const folder = process.env.TENEBRISONA_E2E_SAVE_TO
if (folder) {
  dialog.showSaveDialog = async (...args) => ({ canceled: false, filePath: join(folder, basename(args.at(-1).defaultPath)) })
}
