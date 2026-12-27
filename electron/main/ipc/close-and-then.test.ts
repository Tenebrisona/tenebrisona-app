import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ dialog: {}, ipcMain: {} }))
const { closeAndThen } = await import('./lifecycle.ipc.js')

it('runs only after the window closed, and never in a later close that did not ask for it', () => {
  const window = Object.assign(new EventEmitter(), { close: () => void window.emit('close') })
  const install = vi.fn()
  const ask = () => closeAndThen(window as unknown as BrowserWindow, install)

  ask()
  expect(install).not.toHaveBeenCalled()
  window.close() // the Keeper gave up, and closes it later by the button
  window.emit('closed')
  expect(install).not.toHaveBeenCalled()

  const another = Object.assign(new EventEmitter(), { close: () => void another.emit('close') })
  closeAndThen(another as unknown as BrowserWindow, install)
  closeAndThen(another as unknown as BrowserWindow, install)
  another.emit('closed')
  expect(install).toHaveBeenCalledOnce()
})
