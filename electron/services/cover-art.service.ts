import { randomUUID } from 'node:crypto'
import { canBeCover, deleteCover, findLocalCover, readImageFile, saveCover } from './cover-files.service.js'
import { readImageInfo } from './cover-image.js'
import { getCoverKey, setCoverKey } from './cover-keys.js'
import { areAllOut, Cooldown, findAlbumCover, findWebCover, SearchBusy, SearchUnavailable, searchWebCovers } from './cover-search.js'
import type { DownloadedImage, Provider, Web, WebRequest } from './cover-search.js'
import { AssetRepo } from './db/repositories/asset.repo.js'
import { coverQueries, typedQueries } from '../../src/shared/cover-query.js'
import type { Asset } from '../../src/shared/types/investigation.types.js'
import type { AssetCover, CoverFound, CoverKeyProvider, CoverSearchOptions, CoverSearchResult, CoverStyle } from '../../src/shared/types/ipc.js'

/** Between two sounds, so that the search never takes the disk from an import or from what is playing. */
const LOCAL_INTERVAL_MS = 50
/** About 10 searches a minute, which is what Wikimedia accepts from a client without a contact. */
const WEB_INTERVAL_MS = 6000
const BUSY_INTERVAL_MS = 5 * 60 * 1000
/** With every provider out, how often to see if one is back. It asks nothing of the internet. */
const COOLDOWN_CHECK_MS = 30 * 1000
/** In a row. After that, the provider is out for a while. */
const MAX_BUSY_ANSWERS = 3

const NO_IMAGE = { cover_file: null, cover_credit: null }
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }

export const isWebSearchOn = (): boolean => process.env.TENEBRISONA_COVER_SEARCH !== 'off'

/** The cover that each sound had when its editor was opened. Its image stays until the editor closes. */
const editing = new Map<number, AssetCover & { isChanged?: true }>()

let last: Promise<unknown> = Promise.resolve()
/** One change at a time: an image that nobody uses must not be deleted while another sound starts to use it. */
function exclusively<T>(change: () => Promise<T>): Promise<T> {
  const result = last.then(change)
  last = result.catch(() => {})
  return result
}

async function deleteIfUnused(file: string | null | undefined): Promise<void> {
  if (!file || AssetRepo.isCoverUsed(file) || [...editing.values()].some(({ cover_file }) => cover_file === file)) return
  // An image left behind only takes room
  await deleteCover(file).catch((error) => console.error('Could not delete a cover', error))
}

export const releaseCover = (file: string): Promise<void> => exclusively(() => deleteIfUnused(file))

/**
 * Null when the sound is gone. What the app finds by itself brings `isWanted`: then
 * it is also null when the Keeper decided first, or when the app is closing.
 */
function store(id: number, image: Buffer, rest: Omit<AssetCover, 'cover_file'>, isWanted?: () => boolean): Promise<AssetCover | null> {
  return exclusively(async () => {
    if (isWanted?.() === false) return null
    const cover = { cover_file: await saveCover(image), ...rest }
    // Sounds can share a file. With the database closed nobody can tell, and it stays
    if (isWanted?.() === false) {
      await deleteIfUnused(cover.cover_file).catch(() => {})
      return null
    }
    const before = AssetRepo.getById(id)?.cover_file
    const isStored = AssetRepo.setCover(id, cover, { onlyIfNew: isWanted !== undefined })
    // Found under an open editor, it is what Cancel goes back to
    if (isStored && isWanted && editing.has(id)) editing.set(id, cover)
    await deleteIfUnused(isStored ? before : cover.cover_file)
    return isStored ? cover : null
  })
}

// --- What the Keeper asks for ---

/** The providers that failed, for the Keeper and for the background. */
let out = new Cooldown<Provider>()
const webOf = (request: WebRequest): Web => ({ request, keyOf: getCoverKey, out })

/** What the Keeper is looking at. Each page keeps its images, and asking for one again replaces only that one. */
interface Session {
  query: string
  style: CoverStyle
  /** The text that had an answer: the next pages are of the same one. */
  answered: string | null
  pages: Map<number, Map<string, DownloadedImage>>
}
let session: Session | null = null

async function searchPages(request: WebRequest, current: Session, page: number): Promise<DownloadedImage[]> {
  const queries = current.answered !== null ? [current.answered] : typedQueries(current.query, current.style)
  for (const query of queries) {
    const images = await searchWebCovers(webOf(request), query, { style: current.style, page })
    if (images.length === 0) continue
    current.answered = query
    return images
  }
  return []
}

export async function searchCovers(request: WebRequest, query: string, { style = 'all', page = 1 }: CoverSearchOptions = {}): Promise<CoverSearchResult> {
  if (!isWebSearchOn()) return { status: 'unavailable' }
  if (session?.query !== query || session.style !== style) session = { query, style, answered: null, pages: new Map() }
  const current = session
  let images: DownloadedImage[]
  try {
    images = await searchPages(request, current, page)
  } catch (error) {
    if (!(error instanceof SearchUnavailable)) throw error
    return { status: 'unavailable' }
  }
  const found = new Map(images.map((image) => [randomUUID() as string, image]))
  current.pages.set(page, found)
  if (found.size === 0) return { status: 'nothing' }
  return {
    status: 'found',
    candidates: [...found].map(([id, { image, credit }]) => ({
      id, credit, thumbnail: `data:${MIME[readImageInfo(image)!.extension]};base64,${image.toString('base64')}`
    }))
  }
}

/** A new key deserves a new chance, whatever the old one did. */
export function changeCoverKey(provider: CoverKeyProvider, key: string | null): void {
  setCoverKey(provider, key)
  out.delete(provider)
}

/** Cancelling the editor only takes back what the Keeper did, and not what the app found meanwhile. */
function markChanged(id: number): void {
  const before = editing.get(id)
  if (before) before.isChanged = true
}

async function storeOrFail(id: number, image: Buffer, rest: Omit<AssetCover, 'cover_file'>): Promise<AssetCover> {
  const cover = await store(id, image, rest)
  markChanged(id)
  if (!cover) throw new Error(`asset ${id} not found`)
  return cover
}

export async function chooseCover(id: number, candidateId: string): Promise<AssetCover> {
  const candidate = [...(session?.pages.values() ?? [])].find((page) => page.has(candidateId))?.get(candidateId)
  if (!candidate) throw new Error('This image is from an older search')
  return storeOrFail(id, candidate.image, { cover_source: 'web', cover_credit: candidate.credit })
}

/** Null when the file is not an accepted image. */
export async function setCoverFromFile(id: number, path: string): Promise<AssetCover | null> {
  const image = await readImageFile(path)
  return image && storeOrFail(id, image, { cover_source: 'upload', cover_credit: null })
}

/** Null when the bytes are not an accepted image. */
export async function setCoverFromBytes(id: number, image: Buffer): Promise<AssetCover | null> {
  return canBeCover(image) ? storeOrFail(id, image, { cover_source: 'upload', cover_credit: null }) : null
}

const coverOf = (id: number): AssetCover | null => {
  const asset = AssetRepo.getById(id)
  return asset ? { cover_file: asset.cover_file, cover_source: asset.cover_source, cover_credit: asset.cover_credit } : null
}

export function beginCoverEdit(id: number): Promise<void> {
  return exclusively(async () => {
    const cover = coverOf(id)
    if (!cover) throw new Error(`asset ${id} not found`)
    // One that was never closed, as after the page is loaded again, was kept
    const forgotten = editing.get(id)
    editing.set(id, cover)
    await deleteIfUnused(forgotten?.cover_file)
  })
}

/** Without `keep`, the sound gets back the cover from before the Keeper changed it. */
export function endCoverEdit(id: number, keep: boolean): Promise<AssetCover | null> {
  return exclusively(async () => {
    const before = editing.get(id)
    const now = coverOf(id)
    editing.delete(id)
    if (before?.isChanged && now && !keep) AssetRepo.setCover(id, before)
    for (const file of new Set([before?.cover_file, now?.cover_file])) await deleteIfUnused(file)
    return coverOf(id)
  })
}

/** For when the app closes over an open editor: nothing was saved. Not in the queue, because the database is about to close. */
export function cancelCoverEdits(): void {
  for (const [id, before] of editing) if (before.isChanged) AssetRepo.setCover(id, before)
  editing.clear()
}

export function removeCover(id: number): Promise<AssetCover> {
  return exclusively(async () => {
    const before = AssetRepo.getById(id)?.cover_file
    const cover: AssetCover = { ...NO_IMAGE, cover_source: 'removed' }
    if (!AssetRepo.setCover(id, cover)) throw new Error(`asset ${id} not found`)
    markChanged(id)
    await deleteIfUnused(before)
    return cover
  })
}

// --- What the app looks for by itself ---

interface Background {
  request: WebRequest
  onFound: (found: CoverFound) => void
  /** For tests. */
  now?: () => number
  cooldownCheck?: number
  localInterval?: number
  webInterval?: number
  busyInterval?: number
}
interface LocalJob {
  id: number
  original: string
}
interface WebJob {
  id: number
  /** The searches for this sound, best first, and the one to do now. They start again when the Keeper writes another title. */
  steps: WebStep[]
  at: number
  /** Who had nothing for this step: a second try does not spend another search there. */
  empty: Set<Provider>
  /** Some step had no clear answer, so nobody can say that there is no cover. */
  isUncertain: boolean
}
type WebStep = { album: string; artist: string } | { query: string; style: CoverStyle }

let background: Background | null = null
let isWorking = false
let localJobs: LocalJob[] = []
let webJobs: WebJob[] = []
/** Each sound is tried once while the app is open. */
let tried = new Set<number>()
let wake = () => {}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    wake = () => {
      clearTimeout(timer)
      resolve()
    }
  })
}

function saveFound(id: number, image: Buffer, rest: Omit<AssetCover, 'cover_file'>): Promise<void> {
  const current = background!
  return store(id, image, rest, () => background === current).then((cover) => {
    if (cover) current.onFound({ asset_id: id, cover })
  })
}

const markNone = (id: number) => AssetRepo.setCover(id, { ...NO_IMAGE, cover_source: 'none' }, { onlyIfNew: true })

const getWaiting = (id: number) => {
  const asset = AssetRepo.getById(id)
  return asset && asset.cover_source === null && asset.is_native_only === 0 ? asset : null
}

async function lookInFiles({ id, original }: LocalJob): Promise<void> {
  const asset = getWaiting(id)
  if (!asset?.file_path) return
  const local = await findLocalCover(asset.file_path, original)
  if (!background) return
  if (local) await saveFound(id, local.image, { cover_source: local.source, cover_credit: null })
  // What somebody says has no image
  else if (asset.type === 'voice') markNone(id)
  else if (isWebSearchOn()) webJobs.push({ id, steps: [], at: 0, empty: new Set(), isUncertain: false })
}

/** A music has the cover of its record. Without one, it gets a picture and not a photograph. */
function stepsFor({ title, type, artist, album, mood }: Asset): WebStep[] {
  const style = type === 'music' ? 'art' : 'all'
  const queries = coverQueries(title, { style, mood: type === 'music' ? mood : null }).map((query) => ({ query, style }) as const)
  return type === 'music' && artist && album ? [{ album, artist }, ...queries] : queries
}

/** One step of one sound. What is left to do goes back to the front of the line. */
async function lookInWeb(job: WebJob, web: Web): Promise<void> {
  const { id } = job
  const asset = getWaiting(id)
  if (!asset) return
  const steps = stepsFor(asset)
  if (JSON.stringify(steps) !== JSON.stringify(job.steps)) Object.assign(job, { steps, at: 0, isUncertain: false, empty: new Set() })
  const step = steps.at(job.at)
  // Another title may have something to look for
  if (!step) return
  const found = 'album' in step ? await findAlbumCover(web, step) : await findWebCover(web, step.query, job.empty, step.style)
  if (!background) return
  if (found !== null && found !== 'nothing') return saveFound(id, found.image, { cover_source: 'web', cover_credit: found.credit })
  if (found === null && 'query' in step && areAllOut(web, step.style)) {
    // Nobody answered: this same step waits for them
    webJobs.push(job)
    return
  }
  if (found === null) job.isUncertain = true
  job.at++
  job.empty = new Set()
  if (job.at < steps.length) webJobs.unshift(job)
  // With a doubt, it is tried the next time that the app opens
  else if (!job.isUncertain) markNone(id)
}

async function work(): Promise<void> {
  if (isWorking) return
  isWorking = true
  let nextSearch = 0
  let busyAnswers = 0
  while (background) {
    const { localInterval = LOCAL_INTERVAL_MS, webInterval = WEB_INTERVAL_MS, busyInterval = BUSY_INTERVAL_MS, cooldownCheck = COOLDOWN_CHECK_MS } = background
    const job = localJobs.shift()
    if (job) {
      // A sound that cannot be read now is tried the next time that the app opens
      await lookInFiles(job).catch((error) => console.error('Could not look for a cover in the files', error))
      await pause(localInterval)
      continue
    }
    if (webJobs.length === 0) break
    const wait = nextSearch - Date.now()
    if (wait > 0) {
      await pause(wait)
      continue
    }
    const web = webOf(background.request)
    if (areAllOut(web)) {
      await pause(cooldownCheck)
      continue
    }
    nextSearch = Date.now() + webInterval
    const webJob = webJobs.shift()!
    try {
      await lookInWeb(webJob, web)
      busyAnswers = 0
    } catch (error) {
      if (!(error instanceof SearchBusy)) console.error('Could not look for a cover in the internet', error)
      else if (background) {
        webJobs.push(webJob)
        // The next time, it goes on without the busy one
        if (++busyAnswers >= MAX_BUSY_ANSWERS) out.add('commons')
        else nextSearch = Date.now() + busyInterval
      }
    }
  }
  isWorking = false
}

function queue(jobs: LocalJob[], isUrgent = false): void {
  if (!background || jobs.length === 0) return
  localJobs = isUrgent ? [...jobs, ...localJobs] : [...localJobs, ...jobs]
  wake()
  // Never inside the answer to the page
  setTimeout(() => void work(), background.localInterval ?? LOCAL_INTERVAL_MS)
}

/** For a sound that has just been imported from `original`. */
export function queueNewCover(id: number, original: string): void {
  tried.add(id)
  queue([{ id, original }], true)
}

/** For what is already in the library. */
export function queueMissingCovers(): void {
  if (!background) return
  const jobs = AssetRepo.getWithoutCover().filter(({ id }) => !tried.has(id))
  for (const { id } of jobs) tried.add(id)
  queue(jobs.map(({ id, file_path }) => ({ id, original: file_path! })))
}

/** For the sounds that nobody found a cover for. Without a list, for the whole library. Returns how many will be looked for. */
export function retryMissingCovers(ids?: readonly number[]): number {
  const cleared = AssetRepo.clearMissingCovers(ids)
  for (const id of cleared) tried.delete(id)
  queueMissingCovers()
  return cleared.length
}

/** Until it is called, nothing is looked for. Returns how to stop. */
export function startCoverQueue(options: Background): () => void {
  background = options
  out = new Cooldown(options.now)
  return () => {
    background = null
    localJobs = []
    webJobs = []
    tried = new Set()
    wake()
  }
}
