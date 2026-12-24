import { randomUUID } from 'node:crypto'
import { deleteCover, findLocalCover, readImageFile, saveCover } from './cover-files.service.js'
import { readImageInfo } from './cover-image.js'
import { areAllOut, findWebCover, SearchBusy, SearchUnavailable, searchWebCovers } from './cover-search.js'
import type { DownloadedImage, Provider } from './cover-search.js'
import { AssetRepo } from './db/repositories/asset.repo.js'
import { coverQuery } from '../../src/shared/cover-query.js'
import type { AssetCover, CoverFound, CoverSearchOptions, CoverSearchResult } from '../../src/shared/types/ipc.js'

/** Between two sounds, so that the search never takes the disk from an import or from what is playing. */
const LOCAL_INTERVAL_MS = 50
/** About 10 searches a minute, which is what Wikimedia accepts from a client without a contact. */
const WEB_INTERVAL_MS = 6000
const BUSY_INTERVAL_MS = 5 * 60 * 1000
/** In a row. After that, the provider is out. */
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
    await deleteIfUnused(isStored ? before : cover.cover_file)
    return isStored ? cover : null
  })
}

// --- What the Keeper asks for ---

/** The providers that failed, until the app opens again. */
let out = new Set<Provider>()
let candidates = new Map<string, DownloadedImage>()
let searches = 0

export async function searchCovers(request: typeof fetch, query: string, options: CoverSearchOptions = {}): Promise<CoverSearchResult> {
  void options
  const turn = ++searches
  if (!isWebSearchOn()) return { status: 'unavailable' }
  let images: DownloadedImage[]
  try {
    images = await searchWebCovers(request, query, out)
  } catch (error) {
    if (!(error instanceof SearchUnavailable)) throw error
    return { status: 'unavailable' }
  }
  const found = new Map(images.map((image) => [randomUUID() as string, image]))
  if (turn === searches) candidates = found
  if (found.size === 0) return { status: 'nothing' }
  return {
    status: 'found',
    candidates: [...found].map(([id, { image, credit }]) => ({
      id, credit, thumbnail: `data:${MIME[readImageInfo(image)!.extension]};base64,${image.toString('base64')}`
    }))
  }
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
  const candidate = candidates.get(candidateId)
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
  return readImageInfo(image) && storeOrFail(id, image, { cover_source: 'upload', cover_credit: null })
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
  request: typeof fetch
  onFound: (found: CoverFound) => void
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
  /** What was asked, and who had nothing for it: a second try does not spend another search there. */
  query: string
  empty: Set<Provider>
}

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
  // The title of a song says little about an image, and a voice has none
  else if (asset.type === 'music' || asset.type === 'voice') markNone(id)
  else if (!areAllOut(out) && isWebSearchOn()) webJobs.push({ id, query: '', empty: new Set() })
}

async function lookInWeb(job: WebJob): Promise<void> {
  const { id } = job
  const asset = getWaiting(id)
  if (!asset) return
  const query = coverQuery(asset.title)
  // Another title may have something to look for
  if (!query) return
  if (query !== job.query) {
    job.query = query
    job.empty.clear()
  }
  const found = await findWebCover(background!.request, query, out, job.empty)
  if (!background || found === null) return
  if (found === 'nothing') markNone(id)
  else await saveFound(id, found.image, { cover_source: 'web', cover_credit: found.credit })
}

async function work(): Promise<void> {
  if (isWorking) return
  isWorking = true
  let nextSearch = 0
  let busyAnswers = 0
  while (background) {
    const { localInterval = LOCAL_INTERVAL_MS, webInterval = WEB_INTERVAL_MS, busyInterval = BUSY_INTERVAL_MS } = background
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
    nextSearch = Date.now() + webInterval
    const webJob = webJobs.shift()!
    try {
      await lookInWeb(webJob)
      busyAnswers = 0
    } catch (error) {
      if (!(error instanceof SearchBusy)) console.error('Could not look for a cover in the internet', error)
      else if (++busyAnswers >= MAX_BUSY_ANSWERS) out.add('commons')
      else if (background) {
        webJobs.push(webJob)
        nextSearch = Date.now() + busyInterval
      }
    }
    if (areAllOut(out)) webJobs = []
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
  out = new Set()
  return () => {
    background = null
    localJobs = []
    webJobs = []
    tried = new Set()
    wake()
  }
}
