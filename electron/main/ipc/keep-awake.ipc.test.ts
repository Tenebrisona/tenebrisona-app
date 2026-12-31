import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'

type Handler = (event: { sender: EventEmitter }, isWanted: unknown) => void
const { handlers, start, stop } = vi.hoisted(() => ({ handlers: new Map<string, Handler>(), start: vi.fn(), stop: vi.fn() }))
vi.mock('electron', () => ({
  app: { on: vi.fn() },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
  powerSaveBlocker: { start, stop }
}))
const { registerKeepAwakeHandlers } = await import('./keep-awake.ipc.js')
registerKeepAwakeHandlers()

it('holds the screen once, and lets go when asked or when the page is gone', () => {
  // The first id of Electron is 0
  start.mockReturnValueOnce(0).mockReturnValueOnce(1)
  const sender = new EventEmitter()
  const keepAwake = (isWanted: unknown) => handlers.get('session:keepAwake')!({ sender }, isWanted)
  keepAwake(true)
  keepAwake(true)
  expect(start.mock.calls).toEqual([['prevent-display-sleep']])
  keepAwake(false)
  keepAwake(false)
  expect(stop.mock.calls).toEqual([[0]])
  keepAwake(true)
  sender.emit('render-process-gone')
  expect(stop.mock.calls).toEqual([[0], [1]])
  expect(() => keepAwake('yes')).toThrow(TypeError)
})
