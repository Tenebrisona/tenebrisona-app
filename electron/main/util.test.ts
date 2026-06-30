import { afterEach, expect, it, vi } from 'vitest'

const { app } = vi.hoisted(() => ({ app: { isPackaged: false } }))
vi.mock('electron', () => ({ app }))
const { isDev } = await import('./util.js')

afterEach(() => vi.unstubAllEnvs())

it('is development only outside the installed app, whatever the computer says', () => {
  vi.stubEnv('NODE_ENV', 'development')
  expect(isDev()).toBe(true)
  app.isPackaged = true
  expect(isDev()).toBe(false)
  app.isPackaged = false
  vi.stubEnv('NODE_ENV', 'production')
  expect(isDev()).toBe(false)
})
