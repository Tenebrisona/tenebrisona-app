import { spawn } from 'child_process'
import type { ChildProcess } from 'child_process'
import { basename, extname, join } from 'path'
import { app } from 'electron'
import { resolveAudioFile } from './audio-file.service.js'
import type { DownloadResult } from '../../src/shared/types/ipc.js'

/** So that the file of a video is never taken for the one of another video with the same title. */
const ID_SUFFIX = / \[[^[\]]+\]$/

/** From the start of yt-dlp to the file ready. Hours of ambience in a slow connection fit, and what hangs ends one day. */
const MAX_DOWNLOAD_MS = 30 * 60 * 1000

/** How to stop each one that is running. */
const running = new Set<(status: 'canceled' | 'timed_out') => void>()

/** yt-dlp starts other programs, such as ffmpeg. On Windows its own executable is also two processes, and ending only the first leaves the download going. */
function endTree(child: ChildProcess): void {
  if (process.platform !== 'win32' || child.pid === undefined) {
    child.kill()
    return
  }
  spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
    .on('error', (error) => {
      console.error('Could not run taskkill', error)
      child.kill()
    })
}

/** The two lines that yt-dlp writes at the end. Null when there is no sound at the path. */
async function readOutput(output: string): Promise<DownloadResult | null> {
  const [printed = '', seconds = ''] = output.trim().split(/\r?\n/).map((line) => line.trim())
  // It downloads to the folder of the app, but what it writes is still only text
  const filePath = await resolveAudioFile(printed).catch(() => null)
  if (filePath === null) return null
  const name = basename(filePath, extname(filePath))
  const duration = Math.round(Number(seconds || NaN) * 1000)
  return { status: 'downloaded', filePath, title: name.replace(ID_SUFFIX, '') || name, duration_ms: duration > 0 ? duration : null }
}

export const DownloaderService = {
  /** Every one that is running. What already came stays in the folder, and yt-dlp goes on from there if asked again. */
  cancel(): void {
    for (const stop of running) stop('canceled')
  },

  /** Rejects only for what is not an address of the web. */
  async download(uri: string): Promise<DownloadResult> {
    // Only web addresses: anything else could be read by yt-dlp as an option.
    if (!URL.canParse(uri) || !['http:', 'https:'].includes(new URL(uri).protocol)) {
      throw new TypeError('uri must be an http(s) address')
    }

    // Downloads audio via yt-dlp spawned as a child process, which must be in the PATH.
    return new Promise((resolve) => {
      const outputDir = join(app.getPath('userData'), 'downloads')
      const args = [
        '--extract-audio',
        // The address of a video inside a list would bring the whole list
        '--no-playlist',
        '--audio-format', 'mp3',
        '--audio-quality', '0',
        // With the name of the sound, the image beside it becomes its cover
        '--write-thumbnail',
        '--convert-thumbnails', 'jpg',
        // Without ffmpeg nothing can be converted, and the sound that came is still good
        '--ignore-errors',
        '--socket-timeout', '30',
        '--output', join(outputDir, '%(title).150B [%(id)s].%(ext)s'),
        '--print', 'after_move:filepath',
        '--print', 'after_move:%(duration)s',
        // On Windows, a pipe gets the code page of the system instead
        '--encoding', 'utf-8',
        '--',
        uri
      ]

      // A pipe that nobody reads can fill up and hold yt-dlp forever
      const child = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'ignore'] })
      const finish = (result: DownloadResult) => {
        clearTimeout(timer)
        running.delete(stop)
        resolve(result)
      }
      // Answers now: the end of the process can take a while, or never come
      const stop = (status: 'canceled' | 'timed_out') => {
        endTree(child)
        finish({ status })
      }
      const timer = setTimeout(stop, MAX_DOWNLOAD_MS, 'timed_out')
      running.add(stop)

      let output = ''
      // The text arrives in pieces, cut anywhere: decoding joins a character split in two
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (text: string) => { output += text })
      // The code is not zero for a cover that failed too, so what tells is the file
      child.on('close', (code) => {
        if (!running.has(stop)) return
        void readOutput(output).then((result) => {
          if (!result) console.error(`yt-dlp exited with code ${code} and no sound`)
          finish(result ?? { status: 'failed' })
        })
      })
      child.on('error', (error: NodeJS.ErrnoException) => {
        console.error('Could not run yt-dlp', error)
        finish({ status: error.code === 'ENOENT' ? 'missing_tool' : 'failed' })
      })
    })
  }
}
