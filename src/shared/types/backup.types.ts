/** Why a copy was made. Each reason has its own limit of copies. */
export const BACKUP_REASONS = ['daily', 'manual', 'delete', 'restore'] as const
export type BackupReason = (typeof BACKUP_REASONS)[number]

export interface BackupCopy {
  /** The name of the file, which is how the page chooses one. */
  name: string
  /** ISO 8601. */
  madeAt: string
  reason: BackupReason
  bytes: number
}

export interface BackupStatus {
  /** Newest first. */
  copies: BackupCopy[]
  /** The automatic copy did not work the last time. */
  hasFailed: boolean
  /** Another folder that receives the copies too, such as one in another disk. Null when there is none. */
  mirror: string | null
  /** The last copy did not reach that folder: it may be a disk that is not connected. */
  hasMirrorFailed: boolean
}

export type RestoreResult =
  /** The app closes and opens again with the copy. */
  | { status: 'restarting' }
  | { status: 'canceled' }
  /** `message` is in the language of the interface, for the screen. Nothing changed. */
  | { status: 'refused'; message: string }
