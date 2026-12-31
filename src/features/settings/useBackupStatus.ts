import { useEffect, useState } from 'react'
import type { BackupStatus } from '../../shared/types/backup.types'

/** Null until it is known, and `failed` when the backups could not be read. */
export type KnownBackups = BackupStatus | 'failed' | null

/** The backups, read as Settings opens: its tab tells a failure before it is opened. */
export function useBackupStatus() {
  const [backups, setBackups] = useState<KnownBackups>(null)
  useEffect(() => {
    let isCurrent = true
    window.api.getBackupStatus().then(
      (found) => isCurrent && setBackups(found),
      (cause: unknown) => {
        console.error('[Settings]', cause)
        if (isCurrent) setBackups('failed')
      }
    )
    return () => {
      isCurrent = false
    }
  }, [])
  return [backups, setBackups] as const
}

export const haveBackupsFailed = (backups: KnownBackups) =>
  backups !== null && (backups === 'failed' || backups.hasFailed || backups.hasMirrorFailed)
