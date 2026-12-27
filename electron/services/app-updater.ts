import type { UpdateState } from '../../src/shared/types/ipc.js'
import type { checkForUpdate } from './update-check.js'

/** The part of electron-updater that is used here. */
export interface PackageUpdater {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  requestHeaders: Record<string, string | number | string[] | undefined> | null
  on: (event: 'download-progress', listener: (progress: { percent: number }) => void) => unknown
  checkForUpdates: () => Promise<{ isUpdateAvailable: boolean; updateInfo: { version: string } } | null>
  downloadUpdate: () => Promise<unknown>
  quitAndInstall: (isSilent: boolean, isForceRunAfter: boolean) => void
}

interface Deps {
  check: () => ReturnType<typeof checkForUpdate>
  /** False for a copy that cannot replace itself: the portable one, macOS and the source code. */
  canInstall: boolean
  /** Only called to download, so that a copy that cannot install never loads it. */
  loadUpdater: () => Promise<PackageUpdater>
  onChange: (state: UpdateState) => void
}

/**
 * This copy can replace itself. The portable copy runs from a temporary folder, and what is published
 * for it is not the installer.
 */
export const canInstallUpdates = (isPackaged: boolean, platform: string, env: NodeJS.ProcessEnv): boolean =>
  isPackaged && (platform === 'win32' ? !env.PORTABLE_EXECUTABLE_FILE : platform === 'linux' && Boolean(env.APPIMAGE))

/** Looks for a new version, downloads it when the Keeper asks, and never closes the app by itself. */
export function createAppUpdater({ check, canInstall, loadUpdater, onChange }: Deps) {
  let state: UpdateState = { status: 'idle' }
  let updater: PackageUpdater | null = null

  const set = (next: UpdateState) => {
    state = next
    onChange(next)
  }

  const prepare = async () => {
    const loaded = await loadUpdater()
    loaded.autoDownload = false
    // Whoever closes the app without choosing to restart also gets the new version
    loaded.autoInstallOnAppQuit = true
    // It would send a random id of this copy, for releases in stages, which this app does not have
    loaded.requestHeaders = { 'x-user-staging-id': 'none' }
    loaded.on('download-progress', ({ percent }) => {
      const rounded = Math.floor(percent)
      if (state.status === 'downloading' && state.percent !== rounded) set({ ...state, percent: rounded })
    })
    return loaded
  }

  return {
    state: () => state,

    async check(): Promise<UpdateState> {
      // What is already on its way, or on the disk, is not looked for again
      if (state.status === 'checking' || state.status === 'downloading' || state.status === 'ready') return state
      set({ status: 'checking' })
      const result = await check()
      set(result.status === 'update_available' ? { status: 'available', version: result.version, canInstall, hasFailed: false } : result)
      return state
    },

    async download(): Promise<void> {
      if (state.status !== 'available' || !state.canInstall) return
      const { version } = state
      set({ status: 'downloading', version, percent: 0 })
      try {
        updater ??= await prepare()
        const found = await updater.checkForUpdates()
        if (!found?.isUpdateAvailable) throw new Error(`The package of ${version} was not found`)
        await updater.downloadUpdate()
        set({ status: 'ready', version: found.updateInfo.version })
      } catch (error) {
        console.error('[Update]', error)
        set({ status: 'available', version, canInstall, hasFailed: true })
      }
    },

    /**
     * After the window has closed, which is what saves the session. It waits for nothing: Electron quits right
     * after the last window, and the installer of a common quit, which does not open the app again, would win.
     */
    installAndReopen(): void {
      if (state.status === 'ready') updater?.quitAndInstall(true, true)
    }
  }
}
