import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { beforeEach, expect, it, vi } from 'vitest'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('electron', () => ({ app: { getVersion: () => '1.2.3' }, net: { request } }))
const { requestWithoutRedirect } = await import('./web-request.js')

class FakeCall extends EventEmitter {
  headers: Record<string, string> = {}
  setHeader = (name: string, value: string) => { this.headers[name] = value }
  abort = vi.fn()
  end = vi.fn()
  followRedirect = vi.fn()
}
let call: FakeCall
beforeEach(() => {
  call = new FakeCall()
  request.mockReset().mockReturnValue(call)
})
const ask = (signal = new AbortController().signal) => requestWithoutRedirect('https://a.example/x', { headers: { Authorization: 'k' }, signal })

it('says what the client is, and nothing about who uses it', async () => {
  const answer = ask()
  call.emit('response', Object.assign(Readable.from([Buffer.from('ab'), Buffer.from('c')]), { statusCode: 200, headers: { 'content-length': '3', 'set-cookie': ['x'] } }))
  const response = await answer
  expect(request).toHaveBeenCalledWith({ url: 'https://a.example/x', redirect: 'manual', credentials: 'omit' })
  expect(call.headers).toEqual({ 'User-Agent': 'Tenebrisona/1.2.3 (Desktop Tabletop Audio Manager; https://github.com/Tenebrisona/tenebrisona-app)', Authorization: 'k' })
  expect([response.status, response.headers.get('content-length'), await response.text()]).toEqual([200, '3', 'abc'])
})

it('passes on how long the provider asks to wait', async () => {
  const answer = ask()
  call.emit('response', Object.assign(Readable.from([]), { statusCode: 429, headers: { 'retry-after': '120', 'x-secret': 'y' } }))
  expect([...(await answer).headers]).toEqual([['retry-after', '120']])
})

it('tells where a redirect goes, and never follows it', async () => {
  const answer = ask()
  call.emit('redirect', 302, 'GET', 'https://b.example/y', {})
  // What Electron does next
  call.emit('error', new Error('Redirect was cancelled'))
  const response = await answer
  expect([response.status, response.headers.get('location')]).toEqual([302, 'https://b.example/y'])
  expect(call.followRedirect).not.toHaveBeenCalled()
})

it('ends with the time, and with the network', async () => {
  const control = new AbortController()
  const late = ask(control.signal)
  control.abort()
  await expect(late).rejects.toThrow('timed out')
  expect(call.abort).toHaveBeenCalled()
  const offline = ask()
  call.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'))
  await expect(offline).rejects.toThrow('ERR_INTERNET')
  const empty = ask()
  call.emit('response', Object.assign(Readable.from([]), { statusCode: 304, headers: {} }))
  expect((await empty).body).toBeNull()
})
