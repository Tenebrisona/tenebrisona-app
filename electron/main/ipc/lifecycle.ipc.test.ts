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
const { closeAndThen, guardPageCrash, guardWindowClose } = await import('./lifecycle.ipc.js')

function openWindow() {
  const webContents = Object.assign(new EventEmitter(), { send: vi.fn(), reload: vi.fn(), isCrashed: vi.fn(() => false) })
  const window = Object.assign(new EventEmitter(), { webContents, isDestroyed: vi.fn(() => false), destroy: vi.fn(() => window.emit('closed')) })
  guardWindowClose(window as unknown as BrowserWindow)
  guardPageCrash(window as unknown as BrowserWindow)
  const close = () => {
    const preventDefault = vi.fn()
    window.emit('close', { preventDefault })
    return preventDefault
  }
  const answer = (isSaved: boolean) => electron.ipcMain.emit('app:closeReady', { sender: webContents }, isSaved)
  const closeFor = (action: () => void) => closeAndThen(Object.assign(window, { close }) as unknown as BrowserWindow, action)
  return { window, webContents, close, closeFor, answer }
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

describe('guardPageCrash', () => {
  const crash = async ({ webContents }: ReturnType<typeof openWindow>, reason = 'crashed') => {
    webContents.emit('render-process-gone', {}, { reason, exitCode: 5 })
    await vi.advanceTimersByTimeAsync(0)
  }
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))
  afterEach(() => void vi.restoreAllMocks())

  it('opens the page again, or closes the app, as the user says', async () => {
    const opened = openWindow()
    electron.showMessageBox.mockResolvedValueOnce({ response: 0 }).mockResolvedValueOnce({ response: 1 })
    await crash(opened)
    expect(opened.webContents.reload).toHaveBeenCalledTimes(1)
    expect(opened.window.destroy).not.toHaveBeenCalled()
    await crash(opened, 'oom')
    expect(opened.webContents.reload).toHaveBeenCalledTimes(1)
    expect(opened.window.destroy).toHaveBeenCalledTimes(1)
  })

  it('drops what was going to run after a close that the Keeper gave up on', async () => {
    const restore = vi.fn()
    const opened = openWindow()
    electron.showMessageBox.mockResolvedValueOnce({ response: 1 }).mockResolvedValueOnce({ response: 1 })
    opened.closeFor(restore)
    opened.answer(false)
    await vi.advanceTimersByTimeAsync(0)
    // The page dies later, and "Close the app" destroys the window without a close event
    await crash(opened)
    expect(opened.window.destroy).toHaveBeenCalledTimes(1)
    expect(restore).not.toHaveBeenCalled()

    const saved = openWindow()
    saved.closeFor(restore)
    saved.answer(true)
    expect(restore).toHaveBeenCalledTimes(1)
  })

  it('leaves the question open when the page dies while it saves', async () => {
    const restore = vi.fn()
    const opened = openWindow()
    let answerQuestion: (answer: { response: number }) => void = () => {}
    electron.showMessageBox.mockReturnValueOnce(new Promise((resolve) => { answerQuestion = resolve }))
    opened.closeFor(restore)
    await crash(opened)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(opened.window.destroy).not.toHaveBeenCalled()
    answerQuestion({ response: 0 })
    await vi.advanceTimersByTimeAsync(0)
    expect(opened.webContents.reload).toHaveBeenCalledTimes(1)
    // It closes as always after that, without what was asked before
    opened.close()
    opened.answer(true)
    expect(opened.window.destroy).toHaveBeenCalledTimes(1)
    expect(restore).not.toHaveBeenCalled()
  })

  it('says nothing when the page only closed', async () => {
    await crash(openWindow(), 'clean-exit')
    expect(electron.showMessageBox).not.toHaveBeenCalled()
  })

  it('does not wait for a page that is gone', () => {
    const { window, webContents, close } = openWindow()
    webContents.isCrashed.mockReturnValue(true)
    close()
    expect(webContents.send).not.toHaveBeenCalled()
    expect(window.destroy).toHaveBeenCalledTimes(1)
  })
})
