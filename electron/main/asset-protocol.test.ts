import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../services/db/migrations/index.js'
import { appStingerUrl, MENU_MUSIC_URL, nativeRecordingUrl } from '../../src/shared/local-audio.js'

type Handler = (request: Request) => Promise<Response>
const { protocol, connection } = vi.hoisted(() => ({
  protocol: { handler: null as unknown as Handler },
  connection: {} as { db: Database.Database }
}))
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => dir, getPath: () => dir },
  protocol: { handle: (_scheme: string, handler: Handler) => { protocol.handler = handler } }
}))
vi.mock('../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { AssetRepo } = await import('../services/db/repositories/asset.repo.js')
const { listNativeRecordings } = await import('../services/native-recordings.js')
const { handleAssetProtocol } = await import('./asset-protocol.js')
handleAssetProtocol()

const get = (url: string, headers: Record<string, string> = {}) =>
  protocol.handler({ url, headers: new Headers(headers) } as Request)
let dir: string
let id: number

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tenebrisona-protocol-'))
  writeFileSync(join(dir, 'a.mp3'), '0123456789')
  connection.db = new Database(':memory:')
  runMigrations(connection.db)
  id = AssetRepo.create({ title: 'A', type: 'music', file_path: join(dir, 'a.mp3') }).id
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('serves an imported file by its id, whole or in part', async () => {
  const whole = await get(`tenebris-asset://asset/${id}`)
  expect([whole.status, await whole.text()]).toEqual([200, '0123456789'])
  const part = await get(`tenebris-asset://asset/${id}`, { range: 'bytes=8-' })
  expect([part.status, await part.text()]).toEqual([206, '89'])
})

it('finds nothing by a path, by an unknown id, or for an asset without a file', async () => {
  connection.db.prepare('UPDATE assets SET file_path = NULL WHERE id = ?').run(id)
  const file = encodeURIComponent(join(dir, 'a.mp3'))
  for (const path of [`asset/${file}`, `asset/../${id}`, 'asset/99', `asset/${id}`, `other/${id}`, 'asset/']) {
    expect((await get(`tenebris-asset://${path}`)).status, path).toBe(404)
  }
})

it('serves the cover of a sound, and only an image of the folder of covers', async () => {
  const cover = (file: string | null) => {
    connection.db.prepare('UPDATE assets SET cover_file = ? WHERE id = ?').run(file, id)
    return get(`tenebris-asset://cover/${id}?v=1`)
  }
  mkdirSync(join(dir, 'covers'))
  for (const file of ['covers/a.png', 'covers/a.svg', 'b.png']) writeFileSync(join(dir, file), 'image')
  const response = await cover('a.png')
  expect([response.status, response.headers.get('content-type'), await response.text()]).toEqual([200, 'image/png', 'image'])
  for (const file of [null, 'a.svg', 'none.png', '../b.png', join(dir, 'b.png')]) expect((await cover(file)).status, String(file)).toBe(404)
})

it('serves the music of the menu when this copy has it', async () => {
  expect((await get(MENU_MUSIC_URL)).status).toBe(404)
  mkdirSync(join(dir, 'resources/audio'), { recursive: true })
  writeFileSync(join(dir, 'resources/audio/menu-theme.ogg'), 'theme')
  const response = await get(MENU_MUSIC_URL)
  expect([response.status, await response.text()]).toEqual([200, 'theme'])
  expect((await get('tenebris-asset://theme/other')).status).toBe(404)
  vi.stubEnv('TENEBRISONA_MENU_MUSIC', join(dir, 'none.ogg'))
  expect((await get(MENU_MUSIC_URL)).status).toBe(404)
  vi.unstubAllEnvs()
})

it('does not serve a file that was replaced by something that is not audio', async () => {
  connection.db.prepare('UPDATE assets SET file_path = ? WHERE id = ?').run(join(dir, 'secret.txt'), id)
  writeFileSync(join(dir, 'secret.txt'), 'secret')
  expect((await get(`tenebris-asset://asset/${id}`)).status).toBe(404)
})

it('serves the recordings of the app that this copy has, and only for a slot or a sting', async () => {
  const urls = [nativeRecordingUrl('mythos.level2_drone'), nativeRecordingUrl('chase.pulse_loop.cosmic'), appStingerUrl('phobia_01')]
  for (const url of urls) expect((await get(url)).status).toBe(404)
  const folder = join(dir, 'resources/audio/native')
  mkdirSync(join(folder, 'stingers'), { recursive: true })
  for (const name of ['mythos.level2_drone', 'chase.pulse_loop.cosmic', 'chase.pulse_loop.foot', 'other', 'stingers/phobia_01', 'stingers/other']) writeFileSync(join(folder, `${name}.ogg`), 'drone')
  for (const url of urls) {
    const response = await get(url)
    expect([response.status, response.headers.get('content-type'), await response.text()]).toEqual([200, 'audio/ogg', 'drone'])
  }
  for (const path of [
    'native/other', 'native/chase.pulse_loop.foot', 'native/chase.pulse_loop.vehicle', 'native/../native/mythos.level2_drone', 'native/mythos.level2_drone.ogg', 'native/mythos.level3_heartbeat', 'native/stingers/phobia_01',
    'stinger/other', 'stinger/phobia_02', 'stinger/phobia_01.ogg', 'stinger/../stinger/phobia_01', 'stinger/toString'
  ]) expect((await get(`tenebris-asset://${path}`)).status, path).toBe(404)
  expect(listNativeRecordings()).toEqual({ slots: ['mythos.level2_drone'], chases: ['chase.pulse_loop.cosmic'], stingers: ['phobia_01'] })
  vi.stubEnv('TENEBRISONA_NATIVE_SOUNDS', join(dir, 'none'))
  expect(listNativeRecordings()).toEqual({ slots: [], chases: [], stingers: [] })
  vi.unstubAllEnvs()
})
