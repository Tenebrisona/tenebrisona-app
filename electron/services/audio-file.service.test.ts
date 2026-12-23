import { mkdtemp, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAudioResponse, parseRange, resolveAudioFile } from './audio-file.service.js'

let dir: string
let sound: string

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tenebrisona-'))
  sound = join(dir, 'Porta rangendo #1.MP3')
  await writeFile(sound, '0123456789')
  await writeFile(join(dir, 'secret.txt'), 'secret')
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('resolveAudioFile', () => {
  it('accepts an audio file, whatever the case of its extension', async () => {
    await expect(resolveAudioFile(sound)).resolves.toMatch(/Porta rangendo #1\.MP3$/)
  })

  it('rejects other files, relative paths, folders and missing files', async () => {
    await expect(resolveAudioFile(join(dir, 'secret.txt'))).rejects.toThrow('Unsupported')
    await expect(resolveAudioFile('sound.mp3')).rejects.toThrow('absolute')
    await expect(resolveAudioFile(dir)).rejects.toThrow()
    await expect(resolveAudioFile(join(dir, 'missing.mp3'))).rejects.toThrow()
    await expect(resolveAudioFile(undefined)).rejects.toThrow('absolute')
  })

  // Creating links on Windows requires a special permission.
  it.skipIf(process.platform === 'win32')('rejects a link with an audio name to another file', async () => {
    const link = join(dir, 'link.mp3')
    await symlink(join(dir, 'secret.txt'), link)
    await expect(resolveAudioFile(link)).rejects.toThrow('Unsupported')
  })
})

describe('parseRange', () => {
  it.each([
    ['bytes=0-', { start: 0, end: 9 }],
    ['bytes=2-4', { start: 2, end: 4 }],
    ['bytes=5-99', { start: 5, end: 9 }],
    ['bytes=-3', { start: 7, end: 9 }],
    ['bytes=10-', null],
    ['bytes=-', null],
    ['bytes=0-1,3-4', null]
  ])('%s', (header, expected) => {
    expect(parseRange(header, 10)).toEqual(expected)
  })
})

describe('createAudioResponse', () => {
  it('sends the whole file', async () => {
    const response = await createAudioResponse(sound, null)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('audio/mpeg')
    expect(await response.text()).toBe('0123456789')
  })

  it('sends only the requested range', async () => {
    const response = await createAudioResponse(sound, 'bytes=2-4')
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(await response.text()).toBe('234')
  })

  it('answers 416 and 404', async () => {
    expect((await createAudioResponse(sound, 'bytes=50-')).status).toBe(416)
    expect((await createAudioResponse(join(dir, 'gone.mp3'), null)).status).toBe(404)
  })
})
