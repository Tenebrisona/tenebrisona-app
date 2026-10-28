import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { AssetType } from '../../../src/shared/types/investigation.types.js'
import type { AssetCover, CoverSearchResult, CoverUploadResult } from '../../../src/shared/types/ipc.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection, userData, showOpenDialog, fetch, send, image } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database },
  userData: { path: '' },
  showOpenDialog: vi.fn(),
  fetch: vi.fn(),
  send: vi.fn(),
  image: { isEmpty: () => false as boolean, resize: vi.fn(), toPNG: vi.fn(), toJPEG: vi.fn() }
}))
vi.mock('electron', () => ({
  app: { getPath: () => userData.path, once: vi.fn() },
  BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [{ webContents: { send } }] },
  dialog: { showOpenDialog },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
  safeStorage: {
    isEncryptionAvailable: () => true, encryptString: (text: string) => Buffer.from(text).reverse(),
    decryptString: (bytes: Buffer) => Buffer.from(bytes).reverse().toString()
  },
  nativeImage: { createFromBuffer: () => image }
}))
vi.mock('../../services/web-request.js', () => ({ requestWithoutRedirect: fetch }))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { AssetRepo } = await import('../../services/db/repositories/asset.repo.js')
const { cancelCoverEdits, startCoverQueue, queueMissingCovers, queueNewCover } = await import('../../services/cover-art.service.js')
const { registerCoverHandlers } = await import('./cover.ipc.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
registerCoverHandlers()
registerLibraryHandlers()

const invoke = async <T>(channel: string, ...args: unknown[]) => (await handlers.get(channel)!({}, ...args)) as T
const png = (tail: number, side = 10) => {
  const head = Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1')
  const size = Buffer.alloc(8)
  size.writeUInt32BE(side, 0)
  size.writeUInt32BE(side, 4)
  return Buffer.concat([head, size, Buffer.from([8, 6, 0, 0, 0, tail])])
}

let dir: string
let stop = () => {}
const onFound = vi.fn()
beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'tenebrisona-covers-')))
  userData.path = join(dir, 'data')
  for (const mock of [showOpenDialog, fetch, send, onFound, image.resize, image.toPNG, image.toJPEG]) mock.mockReset()
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
  vi.stubEnv('TENEBRISONA_COVER_SEARCH', 'on')
  return () => {
    stop()
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  }
})
let now = 0
const start = () => {
  stop = startCoverQueue({ request: fetch, onFound, localInterval: 1, webInterval: 1, busyInterval: 20, cooldownCheck: 5, now: () => now })
}
const write = (name: string, content: string | Buffer = name) => {
  const path = join(dir, name)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
  return path
}
const add = (title: string, type: AssetType = 'sfx', folder = title, native: 0 | 1 = 0) =>
  AssetRepo.create({ title, type, file_path: write(join(folder, `${title}.mp3`)), is_native_only: native }).id
const covers = () => (existsSync(join(userData.path, 'covers')) ? readdirSync(join(userData.path, 'covers')) : [])
const sourceOf = (id: number) => AssetRepo.getById(id)!.cover_source
const result = (title = 'Storm') => ({ id: '11111111-1111-4111-8111-111111111111', title, creator: 'Ana', license: 'cc0', width: 1000, height: 800, license_version: '1.0', foreign_landing_url: 'https://example.org/1' })
const nothing = (url: string) =>
  Response.json(url.includes('commons') ? { batchcomplete: true } : url.includes('metmuseum') ? { total: 0, objectIDs: null } : url.includes('artic.edu') ? { data: [] } : { results: [], releases: [] })
/** Openverse answers with these results, and the others with nothing. */
const answerWith = (results: object[], thumbnail = png(9)) => fetch.mockImplementation(async (url: string) => {
  if (url.includes('/thumb/')) return new Response(thumbnail)
  return url.includes('openverse') ? Response.json({ results }) : nothing(url)
})
/** The default of 1 s is short when every test runs at once. */
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 15_000 })
vi.setConfig({ testTimeout: 30_000 })
const quiet = () => new Promise((resolve) => setTimeout(resolve, 80))

describe('what the Keeper asks for', () => {
  const search = (query: unknown = 'thunder') => invoke<CoverSearchResult>('cover:search', query)
  const upload = (id: number, path: string | null) => {
    showOpenDialog.mockResolvedValueOnce({ canceled: path === null, filePaths: path === null ? [] : [path] })
    return invoke<CoverUploadResult>('cover:upload', id)
  }

  it('adds the next pages to the first one, and forgets them with another text or style', async () => {
    const id = add('Trovão')
    fetch.mockImplementation(async (url: string) => {
      if (url.includes('/thumb/')) return new Response(png(9, 500))
      const { searchParams } = new URL(url)
      return url.includes('openverse') && searchParams.get('q') === 'door' ? Response.json({ results: [result(`P${searchParams.get('page')}`)] }) : nothing(url)
    })
    const pageOf = async (page: number, style = 'photo') => {
      const answer = await invoke<CoverSearchResult>('cover:search', 'porta', { style, page })
      if (answer.status !== 'found') throw new Error(answer.status)
      return answer.candidates[0]
    }
    const first = await pageOf(1)
    fetch.mockClear()
    const second = await pageOf(2)
    expect([first.credit.title, second.credit.title]).toEqual(['P1', 'P2'])
    // The page goes on with the words that had an answer
    expect(fetch.mock.calls.filter(([url]) => url.includes('images/?'))).toHaveLength(1)
    await invoke('cover:choose', id, first.id)
    await invoke('cover:choose', id, second.id)
    await pageOf(1, 'all')
    await expect(invoke('cover:choose', id, first.id)).rejects.toThrow('older search')
  })

  it('finds images that go to the page without their addresses, and saves the one that is chosen', async () => {
    const id = add('Trovão')
    answerWith([result()])
    const answer = await search()
    if (answer.status !== 'found') throw new Error(answer.status)
    const [candidate] = answer.candidates
    expect(candidate.thumbnail).toBe(`data:image/png;base64,${png(9).toString('base64')}`)
    expect(JSON.stringify(answer)).not.toContain('thumb/')
    const cover = await invoke<AssetCover>('cover:choose', id, candidate.id)
    expect(cover).toEqual({
      cover_file: expect.stringMatching(/^[\da-f]{32}\.png$/), cover_source: 'web',
      cover_credit: { title: 'Storm', author: 'Ana', license: 'CC0 1.0', source_url: 'https://example.org/1' }
    })
    expect(AssetRepo.getById(id)).toMatchObject(cover)
    expect(covers()).toEqual([cover.cover_file])
    expect(readFileSync(join(userData.path, 'covers', cover.cover_file!))).toEqual(png(9))

    // The next search forgets it
    await search('rain')
    await expect(invoke('cover:choose', id, candidate.id)).rejects.toThrow('older search')
  })

  it('tells an empty answer from no answer', async () => {
    answerWith([])
    expect(await search()).toEqual({ status: 'nothing' })
    fetch.mockRejectedValue(new TypeError('offline'))
    expect(await search()).toEqual({ status: 'unavailable' })
    vi.stubEnv('TENEBRISONA_COVER_SEARCH', 'off')
    fetch.mockClear()
    expect(await search()).toEqual({ status: 'unavailable' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses what is not a search, a sound or a candidate', async () => {
    for (const query of [undefined, '', '  ', 'x'.repeat(101), { q: 'x' }, ['x']]) await expect(invoke('cover:search', query)).rejects.toThrow('query')
    for (const id of [0, -1, 1.5, '1', null]) {
      await expect(invoke('cover:choose', id, 'x')).rejects.toThrow('id')
      await expect(invoke('cover:upload', id)).rejects.toThrow('id')
      await expect(invoke('cover:remove', id)).rejects.toThrow('id')
    }
    for (const candidate of [undefined, 7, 'https://example.org/a.png'.repeat(3)]) await expect(invoke('cover:choose', 1, candidate)).rejects.toThrow('candidateId')
    await expect(invoke('cover:choose', 1, 'https://example.org/a.png')).rejects.toThrow('older search')
    await expect(invoke('cover:remove', 99)).rejects.toThrow('not found')
    await expect(invoke('cover:upload', 99)).rejects.toThrow('not found')
    expect(showOpenDialog).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses an image of the computer, told by its bytes', async () => {
    const id = add('Sino')
    expect(await upload(id, null)).toEqual({ status: 'canceled' })
    for (const bad of [write('a.png', '<svg/>'), write('empty.jpg', ''), write('huge.png', Buffer.concat([png(1), Buffer.alloc(10 * 1024 * 1024)])), join(dir, 'gone.png'), dir]) {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(await upload(id, bad)).toMatchObject({ status: 'refused', message: expect.stringContaining('10 MB') })
    }
    expect(sourceOf(id)).toBeNull()
    const original = write('foto.jpg', png(3))
    expect(await upload(id, original)).toMatchObject({ status: 'saved', cover: { cover_source: 'upload', cover_credit: null } })
    expect(readFileSync(original)).toEqual(png(3))
    expect(covers()).toHaveLength(1)
  })

  it('makes a large image smaller, and keeps one that the system cannot read', async () => {
    const id = add('Sino')
    image.resize.mockReturnValue(image)
    image.toPNG.mockReturnValue(png(5))
    const large = write('large.png', png(4, 2000))
    await upload(id, large)
    expect(image.resize).toHaveBeenCalledWith({ width: 512, quality: 'best' })
    expect(readFileSync(join(userData.path, 'covers', covers()[0]))).toEqual(png(5))
    vi.spyOn(image, 'isEmpty').mockReturnValueOnce(true)
    await upload(id, large)
    expect(readFileSync(join(userData.path, 'covers', covers()[0]))).toEqual(png(4, 2000))
    // Unless it would weigh on every list
    vi.spyOn(image, 'isEmpty').mockReturnValueOnce(true)
    expect(await upload(id, write('heavy.png', Buffer.concat([png(4, 2000), Buffer.alloc(1024 * 1024)])))).toMatchObject({ status: 'refused' })
  })

  it('deletes an image only when no sound uses it anymore', async () => {
    const [a, b, c] = [add('A'), add('B'), add('C')]
    const [first, second] = [write('1.png', png(1)), write('2.png', png(2))]
    for (const id of [a, b, c]) await upload(id, first)
    expect(covers()).toHaveLength(1)
    await upload(a, second)
    expect(covers()).toHaveLength(2)
    expect(await invoke('cover:remove', b)).toEqual({ cover_file: null, cover_source: 'removed', cover_credit: null })
    expect(covers()).toHaveLength(2)
    // Removing the sound itself counts too
    await invoke('asset:delete', c)
    await eventually(() => expect(covers()).toHaveLength(1))
    await invoke('asset:delete', a)
    await eventually(() => expect(covers()).toEqual([]))
  })
})

describe('what the app looks for by itself', () => {
  it('uses the image beside the original, whatever the case of its name, and tells the page', async () => {
    start()
    const id = add('Chuva', 'music', 'album')
    write('album/Folder.JPG', png(1))
    write('album/COVER.webp', '<svg/>')
    queueMissingCovers()
    await eventually(() => expect(onFound).toHaveBeenCalledTimes(1))
    const { cover_file } = AssetRepo.getById(id)!
    expect(onFound).toHaveBeenCalledWith({ asset_id: id, cover: { cover_file, cover_source: 'folder', cover_credit: null } })
    expect(fetch).not.toHaveBeenCalled()

    // The one with the name of the sound says more than the one of the album
    const named = add('Sino', 'music', 'album')
    write('album/SINO.Png', png(7))
    queueMissingCovers()
    await eventually(() => expect(sourceOf(named)).toBe('folder'))
    expect(readFileSync(join(userData.path, 'covers', AssetRepo.getById(named)!.cover_file!))).toEqual(png(7))
    await invoke('asset:delete', named)
    await eventually(() => expect(covers()).toHaveLength(1))

    // A copy in the library was somewhere else before
    const copy = add('Copia', 'music', 'library')
    queueNewCover(copy, join(dir, 'album', 'Copia.mp3'))
    await eventually(() => expect(sourceOf(copy)).toBe('folder'))
    expect(covers()).toHaveLength(1)
  })

  const searches = (host: string) => fetch.mock.calls.map(([url]) => new URL(url))
    .filter((url) => url.hostname.includes(host) && url.searchParams.size > 0).map((url) => url.searchParams.get('q') ?? url.searchParams.get('gsrsearch') ?? url.searchParams.get('query'))
  const COOLDOWN_MS = 10 * 60 * 1000

  it('looks in the internet for all but voices, and sends only words of the title and of the dictionary', async () => {
    start()
    answerWith([result()])
    const ids = [add('01 - Thunder_final.wav'), add('Zyx', 'ambience'), add('Fala', 'voice'), add('Own', 'sfx', 'own', 1)]
    queueMissingCovers()
    await eventually(() => expect(ids.map(sourceOf)).toEqual(['web', 'web', 'none', null]))
    expect(searches('openverse')).toEqual(['lightning storm', 'Zyx'])
    expect(JSON.stringify(fetch.mock.calls)).not.toContain('tenebrisona')
  })

  it('tries the next words only after an empty answer, and then says that there is none', async () => {
    start()
    answerWith([])
    const id = add('Porta rangendo')
    queueMissingCovers()
    await eventually(() => expect(sourceOf(id)).toBe('none'))
    expect(searches('openverse')).toEqual(['old wooden door', 'Porta rangendo', 'door'])
    fetch.mockClear()
    queueMissingCovers()
    await quiet()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('looks for the record of a music, and then for a picture', async () => {
    start()
    const release = '22222222-2222-4222-8222-222222222222'
    let releases: object[] = [{ id: release, score: 100 }]
    fetch.mockImplementation(async (url: string) => {
      if (url.includes('musicbrainz')) return Response.json({ releases })
      return url.includes('coverartarchive') ? new Response(png(9, 500)) : nothing(url)
    })
    const [known, unknown, alone] = [add('Tema', 'music', 'a'), add('Zyx', 'music', 'b'), add('Track 01', 'music', 'c')]
    for (const id of [known, unknown]) AssetRepo.update(id, { artist: 'Ana', album: 'Noite' })
    AssetRepo.update(alone, { mood: 'tense' })
    queueNewCover(known, 'x/Tema.mp3')
    await eventually(() => expect(AssetRepo.getById(known)).toMatchObject({ cover_source: 'web', cover_credit: { title: 'Noite', author: 'Ana' } }))
    expect(searches('artic')).toEqual([])
    releases = []
    queueMissingCovers()
    await eventually(() => expect([unknown, alone].map(sourceOf)).toEqual(['none', 'none']))
    expect(searches('artic')).toEqual(['Zyx', 'dark storm'])
    expect(searches('musicbrainz')).toHaveLength(2)
  })

  it.each([
    ['offline', () => Promise.reject(new TypeError('offline'))],
    ['a limit', async () => new Response('', { status: 429 })]
  ])('rests for 10 minutes when everybody fails (%s), still looks in the files, and then goes on by itself', async (_name, answer) => {
    start()
    fetch.mockImplementation(answer)
    const ids = [add('Thunder'), add('Rain'), add('Wind')]
    queueMissingCovers()
    await eventually(() => expect(fetch).toHaveBeenCalledTimes(4))
    await quiet()
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(ids.map(sourceOf)).toEqual([null, null, null])

    const voice = add('Fala', 'voice')
    queueMissingCovers()
    await eventually(() => expect(sourceOf(voice)).toBe('none'))
    expect(fetch).toHaveBeenCalledTimes(4)

    answerWith([result()])
    now += COOLDOWN_MS
    await eventually(() => expect(ids.map(sourceOf)).toEqual(['web', 'web', 'web']))
  })

  it('goes on with the others when Openverse is over its limit, and writes nothing after a doubt', async () => {
    start()
    fetch.mockImplementation(async (url: string) => (url.includes('openverse') ? new Response('', { status: 429 }) : nothing(url)))
    const ids = [add('Zyx'), add('Wyz'), add('Xyw')]
    queueMissingCovers()
    await eventually(() => expect(searches('commons')).toHaveLength(3))
    await quiet()
    expect(searches('openverse')).toHaveLength(1)
    expect(ids.map(sourceOf)).toEqual([null, null, null])
  })

  it('comes back later to a busy Commons, without asking the others twice, and gives it a rest after three times in a row', async () => {
    start()
    const busy = { error: { code: 'cirrussearch-too-busy-error' } }
    const answers: object[] = [busy, busy, { batchcomplete: true }]
    fetch.mockImplementation(async (url: string) => (url.includes('commons') ? Response.json(answers.shift() ?? busy) : nothing(url)))
    const id = add('Zyx')
    queueMissingCovers()
    await eventually(() => expect(sourceOf(id)).toBe('none'))
    expect([searches('openverse').length, searches('commons').length]).toEqual([1, 3])

    fetch.mockClear()
    const other = add('Wyz')
    queueMissingCovers()
    await eventually(() => expect(searches('commons')).toHaveLength(3))
    await quiet()
    expect([searches('openverse').length, searches('commons').length, sourceOf(other)]).toEqual([1, 3, null])
  })

  it('looks again when a sound that nobody found gets another name', async () => {
    start()
    answerWith([])
    const [id, removed] = [add('Zyx'), add('Wyz')]
    await invoke('cover:remove', removed)
    queueMissingCovers()
    await eventually(() => expect(sourceOf(id)).toBe('none'))
    fetch.mockClear()
    await invoke('asset:update', id, { title: 'Zyx', volume: 0.5 })
    await quiet()
    expect(fetch).not.toHaveBeenCalled()
    answerWith([result()])
    await invoke('asset:update', id, { title: 'Chuva' })
    await invoke('asset:update', removed, { title: 'Vento' })
    await eventually(() => expect(sourceOf(id)).toBe('web'))
    expect(searches('openverse')).toEqual(['heavy rain'])
    expect(sourceOf(removed)).toBe('removed')
  })

  it('leaves a sound that cannot be read for another day', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    start()
    const id = add('Song', 'music')
    rmSync(AssetRepo.getById(id)!.file_path!)
    queueMissingCovers()
    await quiet()
    expect(sourceOf(id)).toBeNull()
  })

  it('never undoes what the Keeper decided while it was looking', async () => {
    start()
    const id = add('Thunder')
    let answer!: (response: Response) => void
    answerWith([result()])
    fetch.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    queueMissingCovers()
    await eventually(() => expect(fetch).toHaveBeenCalled())
    await invoke('cover:remove', id)
    answer(Response.json({ results: [result()] }))
    await eventually(() => expect(fetch).toHaveBeenCalledTimes(2))
    await quiet()
    await eventually(() => expect(covers()).toEqual([]))
    expect(sourceOf(id)).toBe('removed')
    expect(onFound).not.toHaveBeenCalled()
  })

  it('never uses the internet when it is turned off', async () => {
    vi.stubEnv('TENEBRISONA_COVER_SEARCH', 'off')
    start()
    const id = add('Thunder')
    queueMissingCovers()
    await quiet()
    expect(fetch).not.toHaveBeenCalled()
    expect(sourceOf(id)).toBeNull()
  })
})

describe('while the editor is open', () => {
  const set = (id: number, tail: number) => invoke<CoverUploadResult>('cover:setFromBytes', id, new Uint8Array(png(tail)))

  it('gives back the cover from before, with its image, and drops the ones that were tried', async () => {
    const id = add('Trovão')
    await set(id, 1)
    const before = AssetRepo.getById(id)
    const [file] = covers()
    await invoke('cover:beginEdit', id)
    await set(id, 2)
    await invoke('cover:remove', id)
    await set(id, 3)
    expect(covers()).toHaveLength(2)
    expect(await invoke('cover:endEdit', id, false)).toEqual({ cover_file: file, cover_source: 'upload', cover_credit: null })
    expect(AssetRepo.getById(id)).toEqual(before)
    expect(covers()).toEqual([file])
  })

  it('keeps the new one when the editor is saved, and drops the old image', async () => {
    const id = add('Trovão')
    await set(id, 1)
    const [old] = covers()
    await invoke('cover:beginEdit', id)
    await set(id, 2)
    expect(await invoke('cover:endEdit', id, true)).toMatchObject({ cover_source: 'upload' })
    expect(covers()).toHaveLength(1)
    expect(covers()).not.toContain(old)
  })

  it('does not take back what the app found meanwhile', async () => {
    const id = add('Trovão')
    await invoke('cover:beginEdit', id)
    AssetRepo.setCover(id, { cover_file: 'x.png', cover_source: 'folder', cover_credit: null }, { onlyIfNew: true })
    expect(await invoke('cover:endEdit', id, false)).toMatchObject({ cover_source: 'folder' })
    expect(await invoke('cover:endEdit', 99, false)).toBeNull()
    await expect(invoke('cover:beginEdit', 99)).rejects.toThrow('not found')
  })

  it('goes back to what the app found, when the Keeper changed that', async () => {
    const id = add('Trovão')
    write('Trovão/cover.png', png(7))
    await invoke('cover:beginEdit', id)
    start()
    queueMissingCovers()
    await eventually(() => expect(sourceOf(id)).toBe('folder'))
    const found = AssetRepo.getById(id)
    await set(id, 2)
    await invoke('cover:endEdit', id, false)
    expect(AssetRepo.getById(id)).toEqual(found)
    expect(covers()).toEqual([found!.cover_file])
  })

  it('gives back the cover when the app closes over the editor', async () => {
    const [changed, untouched] = [add('Trovão'), add('Sino')]
    await set(changed, 1)
    const before = AssetRepo.getById(changed)
    await invoke('cover:beginEdit', changed)
    await invoke('cover:beginEdit', untouched)
    await invoke('cover:remove', changed)
    cancelCoverEdits()
    expect(AssetRepo.getById(changed)).toEqual(before)
    expect(sourceOf(untouched)).toBeNull()
    expect(covers()).toEqual([before!.cover_file])
  })

  it('refuses bytes that are not an image', async () => {
    const id = add('Trovão')
    expect(await invoke('cover:setFromBytes', id, new Uint8Array(Buffer.from('<svg/>')))).toMatchObject({ status: 'refused' })
    for (const bytes of ['x', null, new Uint8Array(0), [1, 2]]) await expect(invoke('cover:setFromBytes', id, bytes)).rejects.toThrow('bytes')
    expect(sourceOf(id)).toBeNull()
  })
})

describe('the keys of the providers', () => {
  it('never come back to the page, and are not saved as they are', async () => {
    expect(await invoke('cover:getKeys')).toEqual({ pexels: false, pixabay: false })
    expect(await invoke('cover:setKey', 'pexels', ' abc-123 ')).toEqual({ pexels: true, pixabay: false })
    expect(JSON.stringify(connection.db.prepare('SELECT * FROM settings').all())).not.toContain('abc-123')
    expect(await invoke('cover:setKey', 'pexels', null)).toEqual({ pexels: false, pixabay: false })
    for (const [provider, key] of [['other', 'x'], ['pexels', ''], ['pexels', 'a\r\nX: y'], ['pixabay', 'x'.repeat(201)]]) {
      await expect(invoke('cover:setKey', provider, key), String(key)).rejects.toThrow()
    }
  })
})

it('looks again only for the ones that nobody found', async () => {
  const [none, removed, found, other] = [add('A'), add('B'), add('C'), add('D')]
  const mark = (id: number, cover_source: 'none' | 'removed' | 'upload', cover_file: string | null = null) => AssetRepo.setCover(id, { cover_file, cover_source, cover_credit: null })
  mark(none, 'none')
  mark(removed, 'removed')
  mark(found, 'upload', 'x.png')
  mark(other, 'none')
  expect(await invoke('cover:retryMissing', [none, removed, found])).toBe(1)
  expect([none, removed, found, other].map(sourceOf)).toEqual([null, 'removed', 'upload', 'none'])
  expect(await invoke('cover:retryMissing')).toBe(2)
  await expect(invoke('cover:retryMissing', 'x')).rejects.toThrow('assetIds')
})
