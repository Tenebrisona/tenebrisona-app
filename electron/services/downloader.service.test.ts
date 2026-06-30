import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { beforeEach, expect, it, vi } from 'vitest'

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }))
vi.mock('child_process', () => ({ spawn }))
vi.mock('electron', () => ({ app: { getPath: () => 'data' } }))
const { DownloaderService } = await import('./downloader.service.js')

let child: EventEmitter & { stdout: PassThrough }
beforeEach(() => {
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

it('runs nothing for an address that is not of the web', async () => {
  for (const uri of ['--exec=calc', 'file:///etc/passwd', 'javascript:1', 'x', '']) {
    await expect(DownloaderService.download(uri)).rejects.toThrow(TypeError)
  }
  expect(spawn).not.toHaveBeenCalled()
})

it('gives the address to yt-dlp as the last argument, after the end of the options', async () => {
  const download = DownloaderService.download('https://example.com/?a=1&b=$(calc)')
  finish([Buffer.from('x.mp3\n')])
  await download
  const [, args, options] = spawn.mock.lastCall!
  expect(args.slice(-2)).toEqual(['--', 'https://example.com/?a=1&b=$(calc)'])
  expect(options.shell).toBeFalsy()
})

it('asks for one video even when the address is inside a list', async () => {
  const download = DownloaderService.download('https://example.com/watch?v=1&list=2')
  finish([Buffer.from('x.mp3\n')])
  await download
  const args: string[] = spawn.mock.lastCall![1]
  expect(args).toContain('--no-playlist')
  expect(args.indexOf('--no-playlist')).toBeLessThan(args.indexOf('--'))
})

it('asks yt-dlp to write in UTF-8, which is not what a pipe gets on Windows', async () => {
  const download = DownloaderService.download('https://example.com/som')
  finish([Buffer.from('x.mp3\n')])
  await download
  const args: string[] = spawn.mock.lastCall![1]
  const at = args.indexOf('--encoding')
  expect(at).toBeGreaterThanOrEqual(0)
  expect(at).toBeLessThan(args.indexOf('--'))
  expect(args[at + 1]).toBe('utf-8')
})

it('reads the whole path wherever the output is cut', async () => {
  const path = join('data', 'downloads', 'Órgão da igreja.mp3')
  const output = Buffer.from(`${path}\r\n`)
  for (let cut = 0; cut <= output.length; cut++) {
    const download = DownloaderService.download('https://example.com/som')
    finish([output.subarray(0, cut), output.subarray(cut)])
    expect(await download).toEqual({ filePath: path, title: 'Órgão da igreja.mp3' })
  }
})

it('reports a download that failed and a yt-dlp that is not installed', async () => {
  const failed = DownloaderService.download('https://example.com/som')
  finish([], 1)
  await expect(failed).rejects.toThrow('code 1')
  const missing = DownloaderService.download('https://example.com/som')
  child.emit('error', new Error('spawn yt-dlp ENOENT'))
  await expect(missing).rejects.toThrow('ENOENT')
})
