import type { Locale } from '../i18n/locales.js'

export interface ChangelogSection {
  version: string
  /** YYYY-MM-DD, or null while it is not released. */
  date: string | null
  groups: { title: string; items: string[] }[]
}

export interface AppVersionInfo {
  version: string
  /** `development` when it runs from the source. */
  channel: 'development' | 'release'
  electron: string
  chrome: string
  node: string
  platform: string
  /** Newest first. Empty if the file is not there. */
  changelog: Record<Locale, ChangelogSection[]>
}

export type UpdateCheckResult =
  | { status: 'up_to_date' | 'offline_or_unavailable' }
  | { status: 'update_available'; version: string }

/** Where the update of the app is. The main process has it, and the pages follow. */
export type UpdateState =
  | { status: 'idle' | 'checking' | 'up_to_date' | 'offline_or_unavailable' }
  /** Without `canInstall`, such as in the portable copy, the way is the page of the releases. */
  | { status: 'available'; version: string; canInstall: boolean; hasFailed: boolean }
  | { status: 'downloading'; version: string; percent: number }
  /** Installs when the app closes. */
  | { status: 'ready'; version: string }
