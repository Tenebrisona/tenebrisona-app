import { readImageInfo } from './cover-image.js'
import type { CoverCredit } from '../../src/shared/types/investigation.types.js'
import type { CoverKeyProvider, CoverSearchOptions, CoverStyle } from '../../src/shared/types/ipc.js'

const TIMEOUT_MS = 5000
const MAX_REDIRECTS = 3
const MAX_JSON_BYTES = 2 * 1024 * 1024
const MAX_THUMBNAIL_BYTES = 4 * 1024 * 1024
/** Asked of each provider at once. The Met answers one object at a time, so it is not more. */
const RESULTS = 6
/** Without anybody to choose, the first ones that open are enough, and Commons loses many to its filter. */
const COMMONS_AUTO_RESULTS = 12
const MAX_AUTO_DOWNLOADS = 3
/** Smaller than this, it is an icon; wider or taller, a strip that no square can show. */
const MIN_SIDE = 180
const MAX_RATIO = 2.4
const MIN_RATIO = 0.42

/** A name with a dot in front takes one name before it, such as `ia800100.us.archive.org`. */
type Hosts = readonly string[]
const OPENVERSE_HOSTS: Hosts = ['api.openverse.org']
const COMMONS_HOSTS: Hosts = ['commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org']
const MUSICBRAINZ_HOSTS: Hosts = ['musicbrainz.org']
/** The Cover Art Archive sends to the Internet Archive, which sends to the computer that has the file. */
const ALBUM_HOSTS: Hosts = ['coverartarchive.org', 'archive.org', '.us.archive.org', '.ca.archive.org']

/** Some providers filter what they know to be adult. The words are what is left for the others. */
const UNSAFE = /\b(nud(?:e|es|ity|ism|ist)|naked|topless|sex(?:ual|uality|y)?|porn\w*|erotic\w*|fetish\w*|bdsm|genital\w*|penis\w*|vagina\w*|vulva\w*|breasts?|nipples?|masturbat\w*|intercourse|ejaculat\w*|hentai|nus?|nuas?|pelad[oa]s?|sexo)\b/i
/** What an encyclopedia has a lot of, and says nothing as a cover. */
const DRAWN_FACTS = /\b(?:maps?|diagrams?|charts?|graphs?|flags?|coats? of arms|logos?|icons?|scan(?:s|ned)?|pages?|documents?|texts?|tables?|screenshots?|signatures?)\b/i
/** The categories that Commons uses to look after its files, such as "Pages with maps", in any photograph with a place. */
const HOUSEKEEPING = /^(?:pages|files|media|images|photos|uploads?|flickr)\b.*\b(?:with|without|using|needing|from|by|uploaded|reviewed|missing)\b/i

export interface FoundImage {
  url: string
  hosts: Hosts
  credit: CoverCredit
  /** Of the original, when the provider says it: the thumbnail may be small. */
  size?: { width: number; height: number }
}
export interface DownloadedImage {
  image: Buffer
  credit: CoverCredit
}

/** The search did not answer, or asked for a pause. */
export class SearchUnavailable extends Error {
  /** How long the provider asked to wait, if it did. */
  retryAfterMs?: number
}
/** The provider works, and asked to come back later. */
export class SearchBusy extends SearchUnavailable {}
/** The provider answered, and does not accept what was asked. */
class SearchRefused extends SearchUnavailable {}
/** Only this address failed. */
class Refused extends Error {}

/** Never follows a redirect: it answers with its status and its `Location`. */
export type WebRequest = (url: string, options: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>

export const COOLDOWN_MS = 10 * 60 * 1000
/** A provider that asks for days is asked again the next time that the app opens, or after this. */
const MAX_COOLDOWN_MS = 24 * 60 * 60 * 1000

/** Of `Retry-After`: seconds, or a date. Undefined when it says neither. */
function retryAfterOf(value: string | null): number | undefined {
  const text = value?.trim() ?? ''
  const wait = /^\d+$/.test(text) ? Number(text) * 1000 : /[a-z]/i.test(text) ? Date.parse(text) - Date.now() : NaN
  return Number.isNaN(wait) ? undefined : Math.min(MAX_COOLDOWN_MS, Math.max(1000, wait))
}

/** Who failed, for a while: the internet comes back, and a limit ends. */
export class Cooldown<T extends string = string> {
  readonly #until = new Map<T, number>()
  readonly #now: () => number
  constructor(now: () => number = Date.now) {
    this.#now = now
  }
  add(name: T, ms = COOLDOWN_MS): void {
    this.#until.set(name, this.#now() + ms)
  }
  delete(name: T): void {
    this.#until.delete(name)
  }
  has(name: T): boolean {
    return this.#now() < (this.#until.get(name) ?? 0)
  }
}

export interface Web {
  request: WebRequest
  /** Null when the Keeper has none. It only goes to its provider, and never to a log. */
  keyOf: (provider: CoverKeyProvider) => string | null
  out: Cooldown<Provider>
}

const isAllowedHost = (host: string, hosts: Hosts): boolean =>
  hosts.some((allowed) => (allowed.startsWith('.') ? host.endsWith(allowed) && /^[a-z\d-]+$/.test(host.slice(0, -allowed.length)) : host === allowed))

/** No name of the lists is an IP address, so neither is what passes. */
function assertAllowed(address: string, hosts: Hosts): URL {
  const url = URL.canParse(address) ? new URL(address) : null
  if (url?.protocol !== 'https:' || !isAllowedHost(url.hostname, hosts) || url.port || url.username || url.password) {
    throw new Refused('address outside of the provider')
  }
  return url
}

/** The Internet Archive may still answer with http, and has the same file in https. Anything else stays as it is. */
function resolveRedirect(from: URL, location: string | null): string {
  if (!location || !URL.canParse(location, from.href)) throw new Refused('redirect to nowhere')
  return new URL(location, from).href.replace(/^http:\/\//, 'https://')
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

interface Download {
  url: string
  hosts: Hosts
  limit: number
  /** With a secret: they never go to another host. */
  headers?: Record<string, string>
}

async function download(request: WebRequest, { url, hosts, limit, headers = {} }: Download): Promise<Buffer> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const first = assertAllowed(url, hosts)
  let target = first
  try {
    for (let redirects = 0; ; redirects++) {
      const response = await request(target.href, { headers: target.hostname === first.hostname ? headers : {}, signal })
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        void response.body?.cancel().catch(() => {})
        if (redirects === MAX_REDIRECTS) throw new Refused('too many redirects')
        target = assertAllowed(resolveRedirect(target, response.headers.get('location')), hosts)
        continue
      }
      if (response.status === 429 || response.status >= 500) {
        void response.body?.cancel().catch(() => {})
        throw Object.assign(new SearchUnavailable(`status ${response.status}`), { retryAfterMs: retryAfterOf(response.headers.get('retry-after')) })
      }
      if (!response.ok) throw new Refused(`status ${response.status}`)
      return await readLimited(response, limit, signal)
    }
  } catch (error) {
    if (error instanceof Refused || error instanceof SearchUnavailable) throw error
    // The original error stays out: it may have the address, which may have a key
    throw new SearchUnavailable('no answer')
  }
}

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const asRecords = (value: unknown): Json[] => (Array.isArray(value) ? value : isRecord(value) ? Object.values(value) : []).filter(isRecord)

async function readJson(request: WebRequest, address: Omit<Download, 'limit'>): Promise<Json> {
  let answer: string
  try {
    answer = (await download(request, { ...address, limit: MAX_JSON_BYTES })).toString('utf8')
  } catch (error) {
    if (error instanceof Refused) throw new SearchRefused(error.message)
    throw error
  }
  let data: unknown
  try {
    data = JSON.parse(answer)
  } catch {
    throw new SearchUnavailable('unexpected answer')
  }
  if (isRecord(data) && !data.error) return data
  // Commons says it with status 200
  if (isRecord(data) && isRecord(data.error) && String(data.error.code).includes('too-busy')) throw new SearchBusy('too busy')
  // An answer that says nothing is not an empty one
  throw new SearchUnavailable('unexpected answer')
}

function asList(value: unknown): Json[] {
  if (!Array.isArray(value)) throw new SearchUnavailable('unexpected answer')
  return value.filter(isRecord)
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

const sizeOf = (width: unknown, height: unknown): FoundImage['size'] =>
  typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0 ? { width, height } : undefined

const isGoodSize = ({ width, height }: { width: number; height: number }): boolean =>
  Math.min(width, height) >= MIN_SIDE && width / height <= MAX_RATIO && width / height >= MIN_RATIO

interface Question {
  query: string
  /** From 1. */
  page: number
  style: CoverStyle
  /** Nobody will choose: what is probably not a picture stays out. */
  isAuto: boolean
}
type Search = (web: Web, question: Question) => Promise<FoundImage[]>

const searchOpenverse: Search = async ({ request }, { query, page, style }) => {
  const params = new URLSearchParams({ q: query, page_size: String(RESULTS), page: String(page), mature: 'false', filter_dead: 'true' })
  if (style === 'photo') params.set('category', 'photograph')
  if (style === 'art') params.set('category', 'illustration,digitized_artwork')
  const token = process.env.OPENVERSE_TOKEN
  const { results } = await readJson(request, {
    url: `https://api.openverse.org/v1/images/?${params}`, hosts: OPENVERSE_HOSTS, headers: token ? { Authorization: `Bearer ${token}` } : {}
  })
  return asList(results).flatMap(({ id, title, creator, license, license_version, foreign_landing_url, mature, tags, width, height }) => {
    if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id) || mature === true) return []
    if (UNSAFE.test([title, ...asRecords(tags).map(({ name }) => name)].join(' '))) return []
    const code = plain(license)
    const name = code === 'cc0' ? 'CC0' : code === 'pdm' ? 'Public domain' : `CC ${code.toUpperCase()}`
    return [{
      url: `https://api.openverse.org/v1/images/${id}/thumb/`,
      hosts: OPENVERSE_HOSTS,
      size: sizeOf(width, height),
      credit: {
        title: plain(title), author: plain(creator), license: `${name} ${code === 'pdm' ? '' : plain(license_version)}`.trim(), source_url: webAddress(foreign_landing_url)
      }
    }]
  })
}

const searchCommons: Search = async ({ request }, { query, page, isAuto }) => {
  // Its search has operators, which are not what the words of a title mean
  const words = query.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
  if (!words) return []
  const limit = isAuto ? COMMONS_AUTO_RESULTS : RESULTS
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrnamespace: '6', gsrlimit: String(limit),
    gsroffset: String((page - 1) * limit), gsrsearch: `${words} filetype:bitmap`, prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '500',
    iiextmetadatafilter: 'Artist|LicenseShortName|Categories|ImageDescription'
  })
  const answer = await readJson(request, { url: `https://commons.wikimedia.org/w/api.php?${params}`, hosts: COMMONS_HOSTS })
  // Without results, there is no `query` at all
  if (!answer.query && !answer.batchcomplete) throw new SearchUnavailable('unexpected answer')
  const pages = asRecords(isRecord(answer.query) ? answer.query.pages : [])
  return pages
    .sort((a, b) => Number(a.index) - Number(b.index))
    .flatMap(({ title, imageinfo }) => {
      const [info] = asRecords(imageinfo)
      const details = isRecord(info?.extmetadata) ? info.extmetadata : {}
      const detail = (name: string) => (isRecord(details[name]) ? details[name].value : undefined)
      if (typeof info?.thumburl !== 'string') return []
      if (UNSAFE.test([title, detail('Categories'), detail('ImageDescription')].join(' ').replaceAll('_', ' '))) return []
      const name = plain(title).replace(/^File:|\.\w{3,4}$/g, '')
      if (isAuto) {
        if (info.mime !== 'image/jpeg' && info.mime !== 'image/webp') return []
        const categories = String(detail('Categories') ?? '').replaceAll('_', ' ').split('|').filter((category) => !HOUSEKEEPING.test(category.trim()))
        if ([name.replaceAll('_', ' '), ...categories].some((text) => DRAWN_FACTS.test(text))) return []
      }
      return [{
        url: info.thumburl,
        hosts: COMMONS_HOSTS,
        size: sizeOf(info.width, info.height),
        credit: { title: name, author: plain(detail('Artist')), license: plain(detail('LicenseShortName')), source_url: webAddress(info.descriptionurl) }
      }]
    })
}

const searchChicago: Search = async ({ request }, { query, page }) => {
  const params = new URLSearchParams({
    q: query, 'query[term][is_public_domain]': 'true', limit: String(RESULTS), page: String(page),
    fields: 'id,title,artist_title,image_id,is_public_domain,thumbnail,term_titles'
  })
  const { data } = await readJson(request, { url: `https://api.artic.edu/api/v1/artworks/search?${params}`, hosts: ['api.artic.edu'] })
  return asList(data).flatMap(({ id, title, artist_title, image_id, is_public_domain, thumbnail, term_titles }) => {
    if (is_public_domain !== true || !Number.isSafeInteger(id) || typeof image_id !== 'string' || !/^[\da-f-]{36}$/i.test(image_id)) return []
    const details = isRecord(thumbnail) ? thumbnail : {}
    if (UNSAFE.test([title, details.alt_text, ...(Array.isArray(term_titles) ? term_titles : [])].join(' '))) return []
    const size = sizeOf(details.width, details.height)
    // The widths that the museum keeps ready. It refuses one that is larger than the image
    const width = [600, 400].find((ready) => !size || ready <= size.width) ?? 200
    return [{
      url: `https://www.artic.edu/iiif/2/${image_id}/full/${width},/0/default.jpg`,
      hosts: ['www.artic.edu'],
      size,
      credit: { title: plain(title), author: plain(artist_title), license: 'Public domain', source_url: `https://www.artic.edu/artworks/${String(id)}` }
    }]
  })
}

const searchMet: Search = async ({ request }, { query, page }) => {
  const api = 'https://collectionapi.metmuseum.org/public/collection'
  const hosts = ['collectionapi.metmuseum.org']
  const params = new URLSearchParams({ q: query, hasImages: 'true', limit: String(RESULTS), offset: String((page - 1) * RESULTS) })
  // The older /v1/search left the air in October 2026
  const { total, objectIDs } = await readJson(request, { url: `${api}/v1.1/search?${params}`, hosts })
  // Without results, the list is null
  if (typeof total !== 'number') throw new SearchUnavailable('unexpected answer')
  const ids = (Array.isArray(objectIDs) ? objectIDs : []).filter((id) => Number.isSafeInteger(id)).slice(0, RESULTS)
  const objects = await Promise.allSettled(ids.map((id) => readJson(request, { url: `${api}/v1/objects/${String(id)}`, hosts })))
  if (ids.length > 0 && objects.every(({ status }) => status === 'rejected')) throw new SearchUnavailable('no object')
  return objects.flatMap((object, index) => {
    if (object.status === 'rejected') return []
    const { isPublicDomain, primaryImageSmall, title, artistDisplayName, objectName, tags } = object.value
    if (isPublicDomain !== true || typeof primaryImageSmall !== 'string' || !primaryImageSmall) return []
    if (UNSAFE.test([title, objectName, ...asRecords(tags).map(({ term }) => term)].join(' '))) return []
    return [{
      url: primaryImageSmall,
      hosts: ['images.metmuseum.org'],
      credit: {
        title: plain(title), author: plain(artistDisplayName), license: 'Public domain', source_url: `https://www.metmuseum.org/art/collection/search/${String(ids[index])}`
      }
    }]
  })
}

const searchPexels: Search = async ({ request, keyOf }, { query, page }) => {
  const params = new URLSearchParams({ query, per_page: String(RESULTS), page: String(page) })
  const { photos } = await readJson(request, {
    url: `https://api.pexels.com/v1/search?${params}`, hosts: ['api.pexels.com'], headers: { Authorization: keyOf('pexels') ?? '' }
  })
  return asList(photos).flatMap(({ url, alt, photographer, src, width, height }) => {
    if (!isRecord(src) || typeof src.large !== 'string' || UNSAFE.test(plain(alt))) return []
    return [{
      url: src.large,
      hosts: ['images.pexels.com'],
      size: sizeOf(width, height),
      credit: { title: plain(alt), author: plain(photographer), license: 'Pexels License', source_url: webAddress(url) }
    }]
  })
}

const searchPixabay: Search = async ({ request, keyOf }, { query, page }) => {
  const params = new URLSearchParams({
    key: keyOf('pixabay') ?? '', q: query, image_type: 'photo', safesearch: 'true', per_page: String(RESULTS), page: String(page)
  })
  const { hits } = await readJson(request, { url: `https://pixabay.com/api/?${params}`, hosts: ['pixabay.com'] })
  return asList(hits).flatMap(({ pageURL, tags, user, webformatURL, imageWidth, imageHeight }) => {
    if (typeof webformatURL !== 'string' || UNSAFE.test(plain(tags))) return []
    return [{
      url: webformatURL,
      hosts: ['pixabay.com', 'cdn.pixabay.com'],
      size: sizeOf(imageWidth, imageHeight),
      credit: { title: plain(tags), author: plain(user), license: 'Pixabay Content License', source_url: webAddress(pageURL) }
    }]
  })
}

const PROVIDERS = { pexels: searchPexels, pixabay: searchPixabay, openverse: searchOpenverse, commons: searchCommons, chicago: searchChicago, met: searchMet }
type ImageProvider = keyof typeof PROVIDERS
export type Provider = ImageProvider | 'musicbrainz'

const BY_STYLE: Readonly<Record<CoverStyle, readonly ImageProvider[]>> = {
  photo: ['pexels', 'pixabay', 'openverse', 'commons'],
  art: ['chicago', 'met', 'openverse', 'commons'],
  all: ['pexels', 'chicago', 'pixabay', 'met', 'openverse', 'commons']
}
/** Without the Keeper, first the ones that they have a key for, and last the ones that take more questions. */
const AUTO_ORDER: readonly ImageProvider[] = ['pexels', 'pixabay', 'openverse', 'commons', 'chicago', 'met']

const withKey = ({ keyOf }: Web, names: readonly ImageProvider[]): ImageProvider[] =>
  names.filter((name) => (name !== 'pexels' && name !== 'pixabay') || keyOf(name) !== null)
const autoOrder = (web: Web, style: CoverStyle) => withKey(web, style === 'all' ? AUTO_ORDER : BY_STYLE[style])

export const areAllOut = (web: Web, style: CoverStyle = 'all'): boolean => autoOrder(web, style).every((name) => web.out.has(name))

async function ask(web: Web, name: ImageProvider, question: Question): Promise<FoundImage[]> {
  try {
    const found = await PROVIDERS[name](web, question)
    return found.filter(({ size }) => !size || isGoodSize(size))
  } catch (error) {
    // Some refuse a page after the last one
    if (error instanceof SearchRefused && question.page > 1) return []
    if (error instanceof SearchUnavailable && !(error instanceof SearchBusy)) web.out.add(name, error.retryAfterMs)
    throw error
  }
}

/** Null when this image cannot be used, whatever the reason: it says nothing about the search, or about the others. */
async function fetchImage({ request, out }: Web, provider: Provider, { url, hosts, credit, size }: FoundImage): Promise<DownloadedImage | null> {
  try {
    const image = await download(request, { url, hosts, limit: MAX_THUMBNAIL_BYTES })
    const info = readImageInfo(image)
    return info && (size || isGoodSize(info)) ? { image, credit } : null
  } catch (error) {
    // Only who asked for a pause: one image that does not open says nothing about the others
    if (error instanceof SearchUnavailable && error.retryAfterMs !== undefined) out.add(provider, error.retryAfterMs)
    if (error instanceof Refused || error instanceof SearchUnavailable) return null
    throw error
  }
}

/**
 * One image for a sound, without asking anybody. A provider that fails is out for a while, and one
 * that has nothing joins `empty`: neither is asked again. 'nothing' means that every provider
 * answered, and had nothing; null, that nobody can tell. Rejects with SearchBusy when it is worth asking later.
 */
export async function findWebCover(web: Web, query: string, empty: Set<Provider>, style: CoverStyle = 'all'): Promise<DownloadedImage | 'nothing' | null> {
  const names = autoOrder(web, style)
  let busy: SearchBusy | null = null
  for (const name of names) {
    if (web.out.has(name) || empty.has(name)) continue
    try {
      const found = await ask(web, name, { query, page: 1, style, isAuto: true })
      for (const image of found.slice(0, MAX_AUTO_DOWNLOADS)) {
        const downloaded = await fetchImage(web, name, image)
        if (downloaded) return downloaded
        if (web.out.has(name)) break
      }
      if (found.length === 0) empty.add(name)
    } catch (error) {
      if (error instanceof SearchBusy) busy = error
      else if (!(error instanceof SearchUnavailable)) throw error
    }
  }
  if (busy) throw busy
  return names.every((name) => empty.has(name)) ? 'nothing' : null
}

/**
 * Images for the Keeper to choose from, taking turns between the providers. One that answers is enough. The ones
 * that are out are only asked when there is no other: the Keeper may be trying again after the internet came back.
 */
export async function searchWebCovers(web: Web, query: string, { style = 'all', page = 1 }: CoverSearchOptions = {}): Promise<DownloadedImage[]> {
  const all = withKey(web, BY_STYLE[style])
  const names = all.every((name) => web.out.has(name)) ? all : all.filter((name) => !web.out.has(name))
  const answers = await Promise.allSettled(names.map(async (name) => {
    const found = await ask(web, name, { query, page, style, isAuto: false })
    const images = (await Promise.all(found.map((image) => fetchImage(web, name, image)))).filter((image) => image !== null)
    if (found.length > 0 && images.length === 0) throw new SearchUnavailable('no image opened')
    return images
  }))
  const lists = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []))
  const failures = answers.flatMap((answer) => (answer.status === 'rejected' ? [answer.reason as unknown] : []))
  const broken = failures.find((failure) => !(failure instanceof SearchUnavailable))
  if (broken) throw broken
  if (lists.length === 0) throw failures[0]
  return Array.from({ length: RESULTS }, (_, turn) => lists.flatMap((list) => list.slice(turn, turn + 1))).flat()
}

/** Inside quotes, only these two mean something. */
const quoted = (text: string): string => `"${text.replace(/[\\"]/g, '\\$&')}"`

/**
 * The cover of the record that a music says that it is from. Null when nobody can tell. It asks MusicBrainz
 * once, which accepts one question a second: the queue is slower than that.
 */
export async function findAlbumCover(web: Web, { artist, album }: { artist: string; album: string }): Promise<DownloadedImage | 'nothing' | null> {
  const { request, out } = web
  if (out.has('musicbrainz')) return null
  let releases: Json[]
  try {
    const params = new URLSearchParams({ query: `release:${quoted(album)} AND artist:${quoted(artist)}`, fmt: 'json', limit: '3' })
    const answer = await readJson(request, { url: `https://musicbrainz.org/ws/2/release?${params}`, hosts: MUSICBRAINZ_HOSTS })
    releases = asList(answer.releases)
  } catch (error) {
    if (!(error instanceof SearchUnavailable)) throw error
    out.add('musicbrainz', error.retryAfterMs)
    return null
  }
  for (const { id, score } of releases) {
    if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id) || Number(score) < 90) continue
    const source_url = `https://musicbrainz.org/release/${id}`
    const found = await fetchImage(web, 'musicbrainz', {
      url: `https://coverartarchive.org/release/${id}/front-500`, hosts: ALBUM_HOSTS, credit: { title: album, author: artist, license: '', source_url }
    })
    if (found) return found
    if (out.has('musicbrainz')) return null
  }
  return 'nothing'
}
