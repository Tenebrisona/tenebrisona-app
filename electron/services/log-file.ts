import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { format } from 'node:util'

/** Then the file becomes the old one, and the old one before it goes away. */
const MAX_BYTES = 1024 * 1024
/** Of one entry. An error can bring a whole page of a site in its text. */
const MAX_ENTRY = 4000
/** What goes to the clipboard: enough for the last failures, and short enough to paste in a report. */
const MAX_TAIL = 20_000

export type LogSource = 'main' | 'page'
export interface LogFile {
  add: (source: LogSource, ...parts: unknown[]) => void
  /** The end of what is written. Empty when nothing failed. */
  tail: () => string
}

/** The name of the user is in the path of the folder, and the file is made to be sent to someone. */
export function hideHome(text: string, home = homedir()): string {
  // Windows takes any case, and a stack may bring "c:" where the system says "C:"
  const flags = /^[a-z]:/i.test(home) ? 'gi' : 'g'
  // In a file: URL of a stack the bars are the other ones, and in JSON they are doubled
  return [home, home.replaceAll('\\', '/'), home.replaceAll('\\', '\\\\'), encodeURI(home.replaceAll('\\', '/'))]
    .reduce((clean, path) => (path.length > 1 ? clean.replace(new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags), '~') : clean), text)
}

/** Never throws: a log that fails must not bring down what it tells about. */
export function createLogFile(folder: string, { maxBytes = MAX_BYTES, now = () => new Date() } = {}): LogFile {
  const path = join(folder, 'tenebrisona.log')
  const oldPath = join(folder, 'tenebrisona.old.log')
  let last = ''
  let repeated = 0

  const write = (source: LogSource, text: string) => {
    try {
      mkdirSync(folder, { recursive: true })
      if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > maxBytes) renameSync(path, oldPath)
      appendFileSync(path, `${now().toISOString()} [${source}] ${text}\n`)
    } catch {
      // A full disk, or a folder without permission: the console still has it
    }
  }
  const read = (file: string) => {
    try {
      return readFileSync(file, 'utf8')
    } catch {
      return ''
    }
  }
  const tellRepeated = () => {
    if (repeated > 0) write('main', `(the last one came ${repeated} more times)`)
    repeated = 0
  }

  return {
    add(source, ...parts) {
      const text = hideHome(format(...parts)).slice(0, MAX_ENTRY)
      // What fails in a loop would push everything else out of the file
      if (text === last) {
        repeated++
        return
      }
      tellRepeated()
      last = text
      write(source, text)
    },
    tail() {
      tellRepeated()
      const text = read(oldPath).slice(-MAX_TAIL) + read(path)
      return text.length > MAX_TAIL ? text.slice(-MAX_TAIL).replace(/^.*\n/, '') : text
    }
  }
}
