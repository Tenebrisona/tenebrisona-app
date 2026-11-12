import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { decodeSeekIndex, encodeSeekIndex } from '../../src/shared/seek-index.js'

const { paths } = vi.hoisted(() => ({ paths: { userData: '' } }))
vi.mock('electron', () => ({ app: { getPath: () => paths.userData } }))
const { createSeekIndexResponse, deleteSeekIndex, saveSeekIndex } = await import('./seek-index.service.js')

const INDEX = { duration: 700, sampleRate: 44_100, startTime: 0, frameHeader: [255, 251, 144, 0, 0, 0, 0], points: [{ offset: 0, samples: 0 }, { offset: 500, samples: 44_928 }] }
let sound: string
beforeEach(() => {
  paths.userData = mkdtempSync(join(tmpdir(), 'tenebrisona-seek-'))
  sound = join(paths.userData, 'long.mp3')
  writeFileSync(sound, Buffer.alloc(1000, 7))
})
afterEach(() => rmSync(paths.userData, { recursive: true, force: true }))

const read = async () => decodeSeekIndex(await (await createSeekIndexResponse(1, sound)).arrayBuffer())!
/** As the worker does after it read the whole file. */
const save = async () => saveSeekIndex(1, sound, encodeSeekIndex((await read()).stamp, INDEX)!)

it('keeps the table in the folder of the app, and never touches the sound', async () => {
  const before = [readFileSync(sound), statSync(sound).mtimeMs]
  expect((await read()).index).toBeNull()
  expect(await save()).toBe(true)
  expect((await read()).index).toEqual(INDEX)
  expect(readdirSync(join(paths.userData, 'seek-indexes'))).toEqual(['1.idx'])
  expect([readFileSync(sound), statSync(sound).mtimeMs]).toEqual(before)
})

it('forgets the table when the size or the date of the sound changes', async () => {
  await save()
  const { atime, mtime } = statSync(sound)
  utimesSync(sound, atime, new Date(mtime.getTime() + 2000))
  expect((await read()).index).toBeNull()

  await save()
  const saved = statSync(sound)
  writeFileSync(sound, Buffer.alloc(1001, 7))
  utimesSync(sound, saved.atime, saved.mtime)
  expect((await read()).index).toBeNull()
})

it('refuses what is not a table, or is of the file as it was before it changed', async () => {
  const { stamp } = await read()
  await expect(saveSeekIndex(1, sound, new ArrayBuffer(100))).rejects.toThrow(TypeError)
  await expect(saveSeekIndex(1, sound, encodeSeekIndex(stamp, null)!)).rejects.toThrow(TypeError)
  expect(await saveSeekIndex(1, sound, encodeSeekIndex({ ...stamp, mtimeMs: stamp.mtimeMs - 1 }, INDEX)!)).toBe(false)
  expect(existsSync(join(paths.userData, 'seek-indexes'))).toBe(false)
})

it('ignores a damaged table, and leaves nothing of a deleted sound', async () => {
  await save()
  writeFileSync(join(paths.userData, 'seek-indexes', '1.idx'), 'garbage')
  expect((await read()).index).toBeNull()
  await save()
  await deleteSeekIndex(1)
  expect((await read()).index).toBeNull()
  await deleteSeekIndex(1)
})

it('has no answer for a sound that is not there', async () => {
  expect((await createSeekIndexResponse(1, join(paths.userData, 'gone.mp3'))).status).toBe(404)
})
