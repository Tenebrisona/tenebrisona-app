import { spawn } from 'child_process'
import { basename, extname, join } from 'path'
import { app } from 'electron'
import { resolveAudioFile } from './audio-file.service.js'
import type { DownloadResult } from '../../src/shared/types/ipc.js'

/** So that the file of a video is never taken for the one of another video with the same title. */
const ID_SUFFIX = / \[[^[\]]+\]$/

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
      let output = ''
      // The text arrives in pieces, cut anywhere: decoding joins a character split in two
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (text: string) => { output += text })
      // The code is not zero for a cover that failed too, so what tells is the file
      child.on('close', (code) => {
        void readOutput(output).then((result) => {
          if (!result) console.error(`yt-dlp exited with code ${code} and no sound`)
          resolve(result ?? { status: 'failed' })
        })
      })
      child.on('error', (error: NodeJS.ErrnoException) => {
        console.error('Could not run yt-dlp', error)
        resolve({ status: error.code === 'ENOENT' ? 'missing_tool' : 'failed' })
      })
    })
  }
}
