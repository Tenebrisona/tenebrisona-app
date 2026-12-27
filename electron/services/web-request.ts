import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { app, net } from 'electron'
import type { WebRequest } from './cover-search.js'

/**
 * Asks without following a redirect: it answers with its status and its `Location`, for the caller to check.
 * `net.fetch` cannot do that, because with `redirect: 'manual'` it rejects and tells nobody where it would go.
 */
export const requestWithoutRedirect: WebRequest = (url, { headers, signal }) => new Promise((resolve, reject) => {
  signal.throwIfAborted()
  const call = net.request({ url, redirect: 'manual', credentials: 'omit' })
  // What Wikimedia and MusicBrainz ask of a client: a name, a version and where it comes from. Nothing about who uses it
  call.setHeader('User-Agent', `Tenebrisona/${app.getVersion()} (Desktop Tabletop Audio Manager; https://github.com/Tenebrisona/tenebrisona-app)`)
  for (const [name, value] of Object.entries(headers)) call.setHeader(name, value)
  const giveUp = () => {
    call.abort()
    reject(new Error('timed out'))
  }
  signal.addEventListener('abort', giveUp, { once: true })
  // Nobody calls followRedirect, so Electron cancels the request after this
  call.on('redirect', (status, _method, location) => resolve(new Response(null, { status, headers: { location } })))
  call.on('response', (message) => {
    const status = message.statusCode
    const hasBody = status !== 204 && status !== 205 && status !== 304
    const body = hasBody ? (Readable.toWeb(message as unknown as Readable) as ReadableStream<Uint8Array> as unknown as BodyInit) : null
    const headers = Object.fromEntries(['content-length', 'retry-after'].flatMap((name) => {
      const value = message.headers[name]
      return value ? [[name, String(value)]] : []
    }))
    resolve(new Response(body, { status, headers }))
  })
  call.on('error', reject)
  call.end()
})
