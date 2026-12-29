import { isAppStingerId } from './app-stingers.js'
import type { AppStingerId } from './app-stingers.js'
import { isChaseRecordingId } from './native-recordings.js'
import type { RecordingId } from './native-recordings.js'
import { isNativeSoundId } from './native-sounds.js'

/** Accepted local audio formats, by lowercase extension. */
export const AUDIO_MIME_TYPES: Readonly<Record<string, string>> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm'
}

export const ASSET_SCHEME = 'tenebris-asset'
const ASSET_HOST = 'asset'
const COVER_HOST = 'cover'
const NATIVE_HOST = 'native'
const STINGER_HOST = 'stinger'
const SEEK_HOST = 'seek'
/** Answers only if `hasMenuMusic` is true. */
export const MENU_MUSIC_URL = `${ASSET_SCHEME}://theme/menu`

/** The URL carries only the id: file paths never travel from the renderer. */
export function assetUrl(id: number): string {
  return `${ASSET_SCHEME}://${ASSET_HOST}/${id}`
}

/** The table that opens a long sound without reading it again: see `seek-index.ts`. */
export const seekIndexUrl = (id: number): string => `${ASSET_SCHEME}://${SEEK_HOST}/${id}`

/** The version is the name of the image, so that a new one is not taken for the old one. */
export function coverUrl(id: number, version: string): string {
  return `${ASSET_SCHEME}://${COVER_HOST}/${id}?v=${encodeURIComponent(version)}`
}

/** This and the next one answer only for what is in the list of `getNativeRecordings`. */
export const nativeRecordingUrl = (id: RecordingId): string => `${ASSET_SCHEME}://${NATIVE_HOST}/${id}`

export function parseNativeRecordingUrl(url: string): RecordingId | null {
  const id = url.slice(`${ASSET_SCHEME}://${NATIVE_HOST}/`.length)
  return (isNativeSoundId(id) || isChaseRecordingId(id)) && url === nativeRecordingUrl(id) ? id : null
}

export const appStingerUrl = (id: AppStingerId): string => `${ASSET_SCHEME}://${STINGER_HOST}/${id}`

export function parseAppStingerUrl(url: string): AppStingerId | null {
  const id = url.slice(`${ASSET_SCHEME}://${STINGER_HOST}/`.length)
  return isAppStingerId(id) && url === appStingerUrl(id) ? id : null
}

export const parseAssetUrl = (url: string): number | null => parseId(url, ASSET_HOST)
export const parseCoverUrl = (url: string): number | null => parseId(url, COVER_HOST)
export const parseSeekIndexUrl = (url: string): number | null => parseId(url, SEEK_HOST)

function parseId(url: string, expectedHost: string): number | null {
  if (!URL.canParse(url)) return null
  const { protocol, host, pathname } = new URL(url)
  if (protocol !== `${ASSET_SCHEME}:` || host !== expectedHost) return null
  const match = /^\/([1-9]\d{0,14})$/.exec(pathname)
  return match ? Number(match[1]) : null
}
