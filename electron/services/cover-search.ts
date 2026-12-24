import { readImageInfo } from './cover-image.js'
import type { CoverCredit } from '../../src/shared/types/investigation.types.js'

const TIMEOUT_MS = 5000
const MAX_JSON_BYTES = 2 * 1024 * 1024
const MAX_THUMBNAIL_BYTES = 4 * 1024 * 1024
/** Says what the client is, and nothing about who uses it. */
const USER_AGENT = 'cover-art-client/1.0'
const OPENVERSE_HOSTS = ['api.openverse.org']
const COMMONS_HOSTS = ['commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org']
const RESULTS = 12

/** Openverse filters what it knows to be adult. Commons has no filter, so the words are what is left. */
const UNSAFE = /\b(nud(?:e|es|ity|ism|ist)|naked|topless|sex(?:ual|uality|y)?|porn\w*|erotic\w*|fetish\w*|bdsm|genital\w*|penis\w*|vagina\w*|vulva\w*|breasts?|nipples?|masturbat\w*|intercourse|ejaculat\w*|hentai|nus?|nuas?|pelad[oa]s?|sexo)\b/i

export interface FoundImage {
  url: string
  hosts: readonly string[]
  credit: CoverCredit
}
export interface DownloadedImage {
  image: Buffer
  credit: CoverCredit
}

/** The provider did not answer, or asked for a pause. */
export class SearchUnavailable extends Error {}
/** Only this address failed. */
class Refused extends Error {}

type Request = typeof fetch

function assertAllowed(address: string, hosts: readonly string[]): void {
  const url = URL.canParse(address) ? new URL(address) : null
  if (url?.protocol !== 'https:' || !hosts.includes(url.hostname) || url.port || url.username || url.password) {
    throw new Refused('address outside of the provider')
  }
}

async function readLimited(response: Response, limit: number, signal: AbortSignal): Promise<Buffer> {
  if (Number(response.headers.get('content-length') ?? 0) > limit) throw new Refused('too big')
  if (!response.body) throw new Refused('empty')
  const reader = response.body.getReader()
  const late = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new SearchUnavailable('timed out')), { once: true }))
  const parts: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), late])
      if (done) return Buffer.concat(parts)
      length += value.length
      if (length > limit) throw new Refused('too big')
      parts.push(value)
    }
  } catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  }
}

async function download(request: Request, url: string, hosts: readonly string[], limit: number): Promise<Buffer> {
  assertAllowed(url, hosts)
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const token = process.env.OPENVERSE_TOKEN
  try {
    const response = await request(url, {
      headers: { 'User-Agent': USER_AGENT, ...(token && hosts === OPENVERSE_HOSTS && { Authorization: `Bearer ${token}` }) },
      credentials: 'omit',
      // Neither provider needs one for these addresses
      redirect: 'error',
      signal
    })
    if (response.status === 429 || response.status >= 500) throw new SearchUnavailable(`status ${response.status}`)
    if (!response.ok) throw new Refused(`status ${response.status}`)
    return await readLimited(response, limit, signal)
  } catch (error) {
    if (error instanceof Refused || error instanceof SearchUnavailable) throw error
    throw new SearchUnavailable('no answer', { cause: error })
  }
}

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const asRecords = (value: unknown): Json[] => (Array.isArray(value) ? value : isRecord(value) ? Object.values(value) : []).filter(isRecord)

async function readJson(request: Request, url: string, hosts: readonly string[]): Promise<Json> {
  try {
    const data: unknown = JSON.parse((await download(request, url, hosts, MAX_JSON_BYTES)).toString('utf8'))
    if (isRecord(data) && !data.error) return data
  } catch (error) {
    if (error instanceof SearchUnavailable) throw error
  }
  // An answer that says nothing is not an empty one
  throw new SearchUnavailable('unexpected answer')
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#039': "'", nbsp: ' ' }
/** Plain text for the screen: Commons answers with HTML. */
function plain(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .slice(0, 5000)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?\w+);/g, (entity, name: string) => ENTITIES[name] ?? entity)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

function webAddress(value: unknown): string {
  if (typeof value !== 'string' || value.length > 500 || !URL.canParse(value)) return ''
  return /^https?:$/.test(new URL(value).protocol) ? value : ''
}

async function searchOpenverse(request: Request, query: string): Promise<FoundImage[]> {
  const params = new URLSearchParams({ q: query, page_size: String(RESULTS), mature: 'false', filter_dead: 'true' })
  const { results } = await readJson(request, `https://api.openverse.org/v1/images/?${params}`, OPENVERSE_HOSTS)
  if (!Array.isArray(results)) throw new SearchUnavailable('unexpected answer')
  return asRecords(results).flatMap(({ id, title, creator, license, license_version, foreign_landing_url, mature, tags }) => {
    if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id) || mature === true) return []
    if (UNSAFE.test([title, ...asRecords(tags).map(({ name }) => name)].join(' '))) return []
    const code = plain(license)
    const name = code === 'cc0' ? 'CC0' : code === 'pdm' ? 'Public domain' : `CC ${code.toUpperCase()}`
    return [{
      url: `https://api.openverse.org/v1/images/${id}/thumb/`,
      hosts: OPENVERSE_HOSTS,
      credit: {
        title: plain(title), author: plain(creator), license: `${name} ${code === 'pdm' ? '' : plain(license_version)}`.trim(), source_url: webAddress(foreign_landing_url)
      }
    }]
  })
}

async function searchCommons(request: Request, query: string): Promise<FoundImage[]> {
  // Its search has operators, which are not what the words of a title mean
  const words = query.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
  if (!words) return []
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrnamespace: '6', gsrlimit: String(RESULTS),
    gsrsearch: `${words} filetype:bitmap`, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '500',
    iiextmetadatafilter: 'Artist|LicenseShortName|Categories|ImageDescription'
  })
  const answer = await readJson(request, `https://commons.wikimedia.org/w/api.php?${params}`, COMMONS_HOSTS)
  // Without results, there is no `query` at all
  const pages = asRecords(isRecord(answer.query) ? answer.query.pages : [])
  return pages
    .sort((a, b) => Number(a.index) - Number(b.index))
    .flatMap(({ title, imageinfo }) => {
      const [info] = asRecords(imageinfo)
      const details = isRecord(info?.extmetadata) ? info.extmetadata : {}
      const detail = (name: string) => (isRecord(details[name]) ? details[name].value : undefined)
      if (typeof info?.thumburl !== 'string') return []
      if (UNSAFE.test([title, detail('Categories'), detail('ImageDescription')].join(' ').replaceAll('_', ' '))) return []
      return [{
        url: info.thumburl,
        hosts: COMMONS_HOSTS,
        credit: {
          title: plain(title).replace(/^File:|\.\w{3,4}$/g, ''), author: plain(detail('Artist')), license: plain(detail('LicenseShortName')),
          source_url: webAddress(info.descriptionurl)
        }
      }]
    })
}

/** Null when this image cannot be used. Rejects with SearchUnavailable when the provider stopped answering. */
async function fetchImage(request: Request, { url, hosts, credit }: FoundImage): Promise<DownloadedImage | null> {
  try {
    const image = await download(request, url, hosts, MAX_THUMBNAIL_BYTES)
    return readImageInfo(image) && { image, credit }
  } catch (error) {
    if (error instanceof Refused) return null
    throw error
  }
}

const PROVIDERS = [searchOpenverse, searchCommons]

/**
 * One image for a sound, without asking anybody. 'nothing' is an empty answer of both
 * providers; null means that there are results, and that none of the first could be used.
 */
export async function findWebCover(request: Request, query: string): Promise<DownloadedImage | 'nothing' | null> {
  for (const search of PROVIDERS) {
    const found = await search(request, query)
    for (const image of found.slice(0, 3)) {
      const downloaded = await fetchImage(request, image)
      if (downloaded) return downloaded
    }
    if (found.length > 0) return null
  }
  return 'nothing'
}

/** Images for the Keeper to choose from. One provider is enough. */
export async function searchWebCovers(request: Request, query: string): Promise<DownloadedImage[]> {
  const images: DownloadedImage[] = []
  let failure: unknown
  for (const search of PROVIDERS) {
    if (images.length >= RESULTS / 2) break
    try {
      const found = (await search(request, query)).slice(0, RESULTS - images.length)
      const answers = await Promise.allSettled(found.map((image) => fetchImage(request, image)))
      for (const answer of answers) {
        if (answer.status === 'rejected') failure = answer.reason
        else if (answer.value) images.push(answer.value)
      }
    } catch (error) {
      failure = error
    }
  }
  if (images.length === 0 && failure) throw failure
  return images
}
