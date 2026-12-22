import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createConnection } from './connection.mjs'

let sockets
class FakeSocket {
  constructor(url) {
    this.url = url
    this.sent = []
    sockets.push(this)
  }
  send(text) { this.sent.push(JSON.parse(text)) }
  close() { this.onclose() }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }) }
}
const statuses = []
const open = () => createConnection({ port: 6768, token: 'secret', client: 'x', moduleVersion: '1.2.0', onState: () => {}, onStatus: (status) => statuses.push(status), WebSocket: FakeSocket })

beforeEach(() => {
  sockets = []
  statuses.length = 0
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

it('sends the token in the first message, and never in the address', () => {
  open()
  sockets[0].onopen()
  expect(sockets[0].url).toBe('ws://127.0.0.1:6768/api/v1/ws')
  expect(sockets[0].sent).toEqual([{ type: 'auth', token: 'secret', client: 'x', moduleVersion: '1.2.0' }])
})

it('comes back by itself, waiting longer each time, and warns once', () => {
  open()
  for (const wait of [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000]) {
    const count = sockets.length
    sockets.at(-1).onclose()
    vi.advanceTimersByTime(wait - 1)
    expect(sockets).toHaveLength(count)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(count + 1)
  }
  expect(statuses).toEqual(['disconnected'])
  sockets.at(-1).receive({ type: 'state', state: null })
  sockets.at(-1).onclose()
  expect(statuses).toEqual(['disconnected', 'connected', 'disconnected'])
  vi.advanceTimersByTime(1000)
  expect(sockets).toHaveLength(9)
})

it('does not insist with a wrong token, and waits out a block', () => {
  open()
  sockets[0].receive({ type: 'error', error: 'too_many_attempts' })
  sockets[0].onclose()
  vi.advanceTimersByTime(60_000)
  expect(sockets).toHaveLength(1)
  vi.advanceTimersByTime(1000)
  sockets[1].receive({ type: 'error', error: 'unauthorized' })
  sockets[1].onclose()
  vi.advanceTimersByTime(600_000)
  expect(sockets).toHaveLength(2)
  expect(statuses.at(-1)).toBe('unauthorized')
})

it('answers each event, also when the line falls or nothing comes', async () => {
  const connection = open()
  await expect(connection.send({ type: 'x' })).rejects.toThrow('not_connected')
  const [socket] = sockets
  socket.receive({ type: 'state', state: null })
  const [first, second, third] = ['a', 'b', 'c'].map((type) => connection.send({ type }))
  const failures = [expect(second).rejects.toThrow('no_session'), expect(third).rejects.toThrow('timeout')]
  socket.receive({ type: 'ack', id: 1 })
  socket.receive({ type: 'error', error: 'no_session', id: 2 })
  await first
  await vi.advanceTimersByTimeAsync(5000)
  await Promise.all(failures)
  const last = connection.send({ type: 'd' })
  const failure = expect(last).rejects.toThrow('not_connected')
  connection.close()
  await failure
  vi.advanceTimersByTime(60_000)
  expect(sockets).toHaveLength(1)
})
