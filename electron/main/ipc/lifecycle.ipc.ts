import { dialog, ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'

/** A page that hung or never loaded cannot answer, and must not block the exit. */
const ANSWER_TIMEOUT_MS = 3000

/**
 * Holds the window open until the renderer saves what it still has in memory.
 * Quitting the app closes the window first, so it goes through here too.
 */
export function guardWindowClose(window: BrowserWindow): void {
  let isAsking = false
  let timeout: ReturnType<typeof setTimeout>

  const ask = () => {
    isAsking = true
    timeout = setTimeout(() => window.destroy(), ANSWER_TIMEOUT_MS)
    window.webContents.send('app:beforeClose')
  }

  const onAnswer = async (event: Electron.IpcMainEvent, isSaved: unknown) => {
    if (!isAsking || event.sender !== window.webContents) return
    clearTimeout(timeout)
    if (isSaved === true) {
      window.destroy()
      return
    }
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: 'Os últimos eventos da sessão não foram salvos.',
      detail: 'Se fechar agora, eles não vão aparecer na linha do tempo.',
      buttons: ['Tentar de novo', 'Voltar ao app', 'Fechar assim mesmo'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (response === 0) ask()
    else if (response === 2) window.destroy()
    else isAsking = false
  }

  ipcMain.on('app:closeReady', onAnswer)
  window.on('close', (event) => {
    event.preventDefault()
    if (!isAsking) ask()
  })
  window.on('closed', () => {
    clearTimeout(timeout)
    ipcMain.off('app:closeReady', onAnswer)
  })
}
