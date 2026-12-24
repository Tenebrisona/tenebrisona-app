import { useEffect, useState } from 'react'
import type { AppVersionInfo } from '../../shared/types/ipc'

export interface AppInfo {
  /** Null until it is known, or if it could not be read. */
  version: AppVersionInfo | null
  /** Null until it is known. */
  hasMenuMusic: boolean | null
}

/** What does not change while the app is open. */
export function useAppInfo(): AppInfo {
  const [version, setVersion] = useState<AppVersionInfo | null>(null)
  const [hasMenuMusic, setHasMenuMusic] = useState<boolean | null>(null)

  useEffect(() => {
    window.api.getVersionInfo().then(setVersion, (cause: unknown) => console.error('Could not read the version', cause))
    window.api.hasMenuMusic().then(setHasMenuMusic, (cause: unknown) => {
      console.error('Could not look for the music of the menu', cause)
      setHasMenuMusic(false)
    })
  }, [])

  return { version, hasMenuMusic }
}
