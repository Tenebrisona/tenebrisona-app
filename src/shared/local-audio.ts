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
/** Answers only if `hasMenuMusic` is true. */
export const MENU_MUSIC_URL = `${ASSET_SCHEME}://theme/menu`

/** The URL carries only the id: file paths never travel from the renderer. */
export function assetUrl(id: number): string {
  return `${ASSET_SCHEME}://${ASSET_HOST}/${id}`
}

/** The version is the name of the image, so that a new one is not taken for the old one. */
export function coverUrl(id: number, version: string): string {
  return `${ASSET_SCHEME}://${COVER_HOST}/${id}?v=${encodeURIComponent(version)}`
}

export const parseAssetUrl = (url: string): number | null => parseId(url, ASSET_HOST)
export const parseCoverUrl = (url: string): number | null => parseId(url, COVER_HOST)

function parseId(url: string, expectedHost: string): number | null {
  if (!URL.canParse(url)) return null
  const { protocol, host, pathname } = new URL(url)
  if (protocol !== `${ASSET_SCHEME}:` || host !== expectedHost) return null
  const match = /^\/([1-9]\d{0,14})$/.exec(pathname)
  return match ? Number(match[1]) : null
}
