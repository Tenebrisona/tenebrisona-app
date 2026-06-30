import { spawn } from 'child_process'
import { join } from 'path'
import { app } from 'electron'

export interface DownloadResult {
  filePath: string
  title: string
}

export const DownloaderService = {
  async download(uri: string): Promise<DownloadResult> {
    // Only web addresses: anything else could be read by yt-dlp as an option.
    if (!URL.canParse(uri) || !['http:', 'https:'].includes(new URL(uri).protocol)) {
      throw new TypeError('uri must be an http(s) address')
    }

    // Downloads audio via yt-dlp spawned as a child process.
    // yt-dlp binary must be bundled in resources/ or available in PATH.
    return new Promise((resolve, reject) => {
      const outputDir = join(app.getPath('userData'), 'downloads')
      const ytDlp = 'yt-dlp' // assumes yt-dlp is in PATH or bundled

      const args = [
        '--extract-audio',
        // The address of a video inside a list would bring the whole list
        '--no-playlist',
        '--audio-format', 'mp3',
        '--audio-quality', '0',
        '--output', join(outputDir, '%(title)s.%(ext)s'),
        '--print', 'after_move:filepath',
        // On Windows, a pipe gets the code page of the system instead
        '--encoding', 'utf-8',
        '--',
        uri
      ]

      // A pipe that nobody reads can fill up and hold yt-dlp forever
      const child = spawn(ytDlp, args, { stdio: ['ignore', 'pipe', 'ignore'] })
      let output = ''
      // The text arrives in pieces, cut anywhere: decoding joins a character split in two
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (text: string) => { output += text })
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`yt-dlp exited with code ${code}`))
          return
        }
        const filePath = output.trim()
        resolve({ filePath, title: filePath.split(/[/\\]/).pop() ?? uri })
      })
      child.on('error', (err) => reject(err))
    })
  }
}
