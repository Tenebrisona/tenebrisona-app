import { beforeEach, expect, it, vi } from 'vitest'
import type { UpdateCheckResult, UpdateState } from '../../src/shared/types/ipc.js'
import { canInstallUpdates, createAppUpdater } from './app-updater.js'
import type { PackageUpdater } from './app-updater.js'

const NEW: UpdateCheckResult = { status: 'update_available', version: '0.4.0' }

let progress: (value: { percent: number }) => void
const packages = {
  autoDownload: true, autoInstallOnAppQuit: false, requestHeaders: null,
  on: vi.fn((_event: string, listener: typeof progress) => void (progress = listener)),
  checkForUpdates: vi.fn(async () => ({ isUpdateAvailable: true, updateInfo: { version: '0.4.0' } }) as Awaited<ReturnType<PackageUpdater['checkForUpdates']>>),
  downloadUpdate: vi.fn(async () => {}),
  quitAndInstall: vi.fn()
}
const start = (result: UpdateCheckResult = NEW, canInstall = true) => {
  const states: UpdateState[] = []
  const check = vi.fn(async () => result)
  const loadUpdater = vi.fn(async () => packages as PackageUpdater)
  return { ...createAppUpdater({ check, canInstall, loadUpdater, onChange: (state) => states.push(state) }), loadUpdater, states }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it.each([
  ['the installed app on Windows', true, 'win32', {}, true],
  ['the portable one', true, 'win32', { PORTABLE_EXECUTABLE_FILE: 'D:\\Tenebrisona.exe' }, false],
  ['an AppImage', true, 'linux', { APPIMAGE: '/home/ana/Tenebrisona.AppImage' }, true],
  ['another package of Linux', true, 'linux', {}, false],
  ['macOS', true, 'darwin', {}, false],
  ['the source code', false, 'win32', {}, false]
])('knows if %s can replace itself', (_name, isPackaged, platform, env, expected) => {
  expect(canInstallUpdates(isPackaged, platform, env)).toBe(expected)
})

it('only tells about the new version: nothing is downloaded without asking', async () => {
  const app = start()
  expect(await app.check()).toEqual({ status: 'available', version: '0.4.0', canInstall: true, hasFailed: false })
  expect(app.states.map(({ status }) => status)).toEqual(['checking', 'available'])
  expect(app.loadUpdater).not.toHaveBeenCalled()
})

it('downloads, tells how much is done, and installs only after it is ready', async () => {
  const app = start()
  app.installAndReopen()
  await app.check()
  packages.downloadUpdate.mockImplementationOnce(async () => [0.4, 41.2, 41.9, 100].forEach((percent) => progress({ percent })))
  await app.download()
  expect(packages).toMatchObject({ autoDownload: false, autoInstallOnAppQuit: true })
  expect(packages.requestHeaders, 'nothing that tells one copy from another').toEqual({ 'x-user-staging-id': 'none' })
  expect(app.states.slice(2)).toEqual([
    { status: 'downloading', version: '0.4.0', percent: 0 },
    { status: 'downloading', version: '0.4.0', percent: 41 },
    { status: 'downloading', version: '0.4.0', percent: 100 },
    { status: 'ready', version: '0.4.0' }
  ])
  expect(packages.quitAndInstall).not.toHaveBeenCalled()
  await app.check()
  await app.download()
  await expect(app.check()).resolves.toEqual({ status: 'ready', version: '0.4.0' })
  app.installAndReopen()
  // At once: Electron does not wait
  expect(packages.quitAndInstall).toHaveBeenCalledExactlyOnceWith(true, true)
})

it.each([
  ['fails', () => packages.downloadUpdate.mockRejectedValueOnce(new Error('sha512 checksum mismatch'))],
  ['has no package', () => packages.checkForUpdates.mockResolvedValueOnce(null)]
])('can be tried again when the download %s', async (_name, breakIt) => {
  const app = start()
  await app.check()
  breakIt()
  await app.download()
  expect(app.state()).toEqual({ status: 'available', version: '0.4.0', canInstall: true, hasFailed: true })
  await app.download()
  expect(app.state()).toEqual({ status: 'ready', version: '0.4.0' })
  expect(packages.on).toHaveBeenCalledOnce()
})

it('downloads nothing in a copy that cannot install, or without a new version', async () => {
  const portable = start(NEW, false)
  await portable.check()
  await portable.download()
  expect(portable.state()).toMatchObject({ status: 'available', canInstall: false })
  const latest = start({ status: 'up_to_date' })
  await latest.check()
  await latest.download()
  expect(latest.state()).toEqual({ status: 'up_to_date' })
  for (const app of [portable, latest]) expect(app.loadUpdater).not.toHaveBeenCalled()
})
