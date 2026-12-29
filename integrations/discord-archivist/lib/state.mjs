/** What the bot must remember between two runs, in a JSON file outside Git. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const DEFAULT_STATE_PATH = join(import.meta.dirname, '..', '..', '..', '.cache', 'archivist-state.json')

/** The oldest leave first. The lists that GitHub returns are much shorter. */
const MAX_IDS = 5000
const MAX_NOTES = 1000

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

function clean(value) {
  const data = isRecord(value) ? value : {}
  const strings = (record) => Object.fromEntries(Object.entries(isRecord(record) ? record : {}).filter(([, text]) => typeof text === 'string'))
  const lists = Object.entries(isRecord(data.seen) ? data.seen : {}).filter(([, ids]) => Array.isArray(ids))
  return {
    version: 1,
    etags: strings(data.etags),
    /** When each source was first read. What is older than that is never news. */
    since: strings(data.since),
    seen: Object.fromEntries(lists.map(([kind, ids]) => [kind, ids.map(String)])),
    /** What each part follows: `notes[kind][id]` is a small record. */
    notes: Object.fromEntries(Object.entries(isRecord(data.notes) ? data.notes : {}).filter(([, records]) => isRecord(records))
      .map(([kind, records]) => [kind, Object.fromEntries(Object.entries(records).filter(([, record]) => isRecord(record)))]))
  }
}

export async function openState(path = DEFAULT_STATE_PATH, warn = console.warn) {
  let data = clean()
  if (path) {
    try {
      data = clean(JSON.parse(await readFile(path, 'utf8')))
    } catch (error) {
      if (error.code !== 'ENOENT') {
        // Without the memory, everything would look new. An empty one starts from now, and posts nothing old
        await rename(path, `${path}.broken`).catch(() => {})
        warn(`The state file could not be read. It is now ${path}.broken, and a new one starts from now.`)
      }
    }
  }

  let writing = Promise.resolve()
  const save = () => {
    if (!path) return Promise.resolve()
    const next = writing.then(async () => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(`${path}.tmp`, JSON.stringify(data, null, 2))
      await rename(`${path}.tmp`, path)
    })
    writing = next.catch(() => {})
    return next
  }

  return {
    /** Writes what is in memory, after whatever is still being written. */
    flush: save,
    has: (kind, id) => (data.seen[kind] ?? []).includes(String(id)),
    add(kind, ...ids) {
      const known = new Set([...(data.seen[kind] ?? []), ...ids.map(String)])
      data.seen[kind] = [...known].slice(-MAX_IDS)
      return save()
    },
    note: (kind, id) => data.notes[kind]?.[id],
    notes: (kind) => Object.entries(data.notes[kind] ?? {}),
    write(kind, id, record) {
      data.notes[kind] = Object.fromEntries(Object.entries({ ...data.notes[kind], [id]: record }).slice(-MAX_NOTES))
      return save()
    },
    erase(kind, ...ids) {
      if (!ids.some((id) => data.notes[kind]?.[id])) return Promise.resolve()
      data.notes[kind] = Object.fromEntries(Object.entries(data.notes[kind]).filter(([id]) => !ids.includes(id)))
      return save()
    },
    since: (source) => data.since[source],
    begin(source, when) {
      data.since[source] = when
      return save()
    },
    etag: (url) => data.etags[url],
    setEtag(url, etag) {
      if (etag) data.etags[url] = etag
      else delete data.etags[url]
      return save()
    }
  }
}
