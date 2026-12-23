import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { electron } = vi.hoisted(() => ({
  electron: { ipcMain: null as unknown as EventEmitter, showMessageBox: vi.fn() }
}))
vi.mock('electron', () => ({
  get ipcMain() { return electron.ipcMain },
  dialog: { showMessageBox: electron.showMessageBox }
}))
const { guardWindowClose } = await import('./lifecycle.ipc.js')

function openWindow() {
  const webContents = { send: vi.fn() }
  const window = Object.assign(new EventEmitter(), { webContents, destroy: vi.fn(() => window.emit('closed')) })
  guardWindowClose(window as unknown as BrowserWindow)
  const close = () => {
    const preventDefault = vi.fn()
    window.emit('close', { preventDefault })
    return preventDefault
  }
  const answer = (isSaved: boolean) => electron.ipcMain.emit('app:closeReady', { sender: webContents }, isSaved)
  return { window, webContents, close, answer }
}

beforeEach(() => {
  electron.ipcMain = new EventEmitter()
  electron.showMessageBox.mockReset()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

describe('guardWindowClose', () => {
  it('waits for the renderer to save before closing', () => {
    const { window, webContents, close, answer } = openWindow()
    expect(close()).toHaveBeenCalled()
    close()
    expect(webContents.send).toHaveBeenCalledTimes(1)
    expect(window.destroy).not.toHaveBeenCalled()
    answer(true)
    expect(window.destroy).toHaveBeenCalledTimes(1)
    expect(electron.ipcMain.listenerCount('app:closeReady')).toBe(0)
  })

  it('closes a window that does not answer', () => {
    const { window, close } = openWindow()
    close()
    vi.advanceTimersByTime(3000)
    expect(window.destroy).toHaveBeenCalledTimes(1)
  })

  it('asks the user when events could not be saved', async () => {
    const { window, webContents, close, answer } = openWindow()
    electron.showMessageBox.mockResolvedValueOnce({ response: 0 }).mockResolvedValueOnce({ response: 1 })
    close()
    answer(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(webContents.send).toHaveBeenCalledTimes(2)
    answer(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(window.destroy).not.toHaveBeenCalled()

    electron.showMessageBox.mockResolvedValueOnce({ response: 2 })
    close()
    answer(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(window.destroy).toHaveBeenCalledTimes(1)
  })
})
