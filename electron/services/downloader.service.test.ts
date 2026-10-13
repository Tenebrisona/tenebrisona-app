import { EventEmitter } from 'node:events'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }))
vi.mock('child_process', () => ({ spawn }))
vi.mock('electron', () => ({ app: { getPath: () => 'data' } }))
const { DownloaderService } = await import('./downloader.service.js')

const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'tenebrisona-download-')))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const path = join(dir, 'Órgão da igreja [abc-123].mp3')
writeFileSync(path, 'x')

let child: EventEmitter & { stdout: PassThrough }
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  spawn.mockReset().mockImplementation(() => {
    child = Object.assign(new EventEmitter(), { stdout: new PassThrough() })
    return child
  })
})

/** Answers like yt-dlp, with the output cut into these pieces. */
function finish(pieces: Buffer[], code = 0): void {
  child.stdout.once('end', () => child.emit('close', code))
  for (const piece of pieces) child.stdout.write(piece)
  child.stdout.end()
}
async function argsFor(uri: string): Promise<string[]> {
  const download = DownloaderService.download(uri)
  finish([])
  await download
  return spawn.mock.lastCall![1]
}

it('runs nothing for an address that is not of the web', async () => {
  for (const uri of ['--exec=calc', 'file:///etc/passwd', 'javascript:1', 'x', '']) {
    await expect(DownloaderService.download(uri)).rejects.toThrow(TypeError)
  }
  expect(spawn).not.toHaveBeenCalled()
})

it('gives the address to yt-dlp as the last argument, after the end of the options', async () => {
  const args = await argsFor('https://example.com/?a=1&b=$(calc)')
  expect(args.slice(-2)).toEqual(['--', 'https://example.com/?a=1&b=$(calc)'])
  expect(spawn.mock.lastCall![2].shell).toBeFalsy()
})

it('asks for one video, with its image, and for a text in UTF-8, which is not what a pipe gets on Windows', async () => {
  const args = await argsFor('https://example.com/watch?v=1&list=2')
  const options = args.slice(0, args.indexOf('--'))
  for (const option of ['--no-playlist', '--write-thumbnail', '--ignore-errors']) expect(options).toContain(option)
  expect(options[options.indexOf('--encoding') + 1]).toBe('utf-8')
  expect(options[options.indexOf('--convert-thumbnails') + 1]).toBe('jpg')
})

it('reads the whole path wherever the output is cut', async () => {
  const output = Buffer.from(`${path}\r\n12.5\r\n`)
  for (let cut = 0; cut <= output.length; cut++) {
    const download = DownloaderService.download('https://example.com/som')
    finish([output.subarray(0, cut), output.subarray(cut)])
    expect(await download).toEqual({ status: 'downloaded', filePath: path, title: 'Órgão da igreja', duration_ms: 12_500 })
  }
})

it('keeps the sound when only something else failed, as the cover without ffmpeg', async () => {
  const download = DownloaderService.download('https://example.com/som')
  finish([Buffer.from(`${path}\nNA\n`)], 1)
  expect(await download).toMatchObject({ status: 'downloaded', filePath: path, duration_ms: null })
})

it('tells a download that failed from a yt-dlp that is not installed', async () => {
  for (const [output, code] of [['', 1], ['', 0], [`${join(dir, 'gone.mp3')}\n1\n`, 0], ['relative.mp3\n1\n', 0]] as const) {
    const failed = DownloaderService.download('https://example.com/som')
    finish([Buffer.from(output)], code)
    expect(await failed).toEqual({ status: 'failed' })
  }
  const missing = DownloaderService.download('https://example.com/som')
  child.emit('error', Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'ENOENT' }))
  expect(await missing).toEqual({ status: 'missing_tool' })
  const broken = DownloaderService.download('https://example.com/som')
  child.emit('error', Object.assign(new Error('spawn yt-dlp EACCES'), { code: 'EACCES' }))
  expect(await broken).toEqual({ status: 'failed' })
})
