import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { connect } from 'node:net'
import type { AddressInfo, Socket } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acceptWebSocket } from './websocket.js'
import type { WebSocketConnection, WebSocketOptions } from './websocket.js'

let server: Server
let port: number
let connection: WebSocketConnection | null
let options: WebSocketOptions
const sockets: Socket[] = []
const onMessage = vi.fn<(text: string) => void>()
const onClose = vi.fn<(code: number) => void>()

beforeEach(async () => {
  onMessage.mockReset()
  onClose.mockReset()
  options = { maxMessageBytes: 1024, onMessage, onClose }
  server = createServer()
  server.on('upgrade', (request, socket, head) => { connection = acceptWebSocket(request, socket, head, options) })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})
afterEach(() => {
  sockets.splice(0).forEach((socket) => socket.destroy())
  connection?.terminate()
  server.close()
})

const HANDSHAKE = {
  Host: 'x', Upgrade: 'websocket', Connection: 'keep-alive, Upgrade',
  'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13'
}

/** A socket that keeps all that it receives. */
async function raw(headers: Record<string, string> = HANDSHAKE, method = 'GET') {
  const socket = connect(port, '127.0.0.1')
  sockets.push(socket)
  let received = Buffer.alloc(0)
  let isClosed = false
  socket.on('data', (chunk) => { received = Buffer.concat([received, chunk]) })
  socket.on('close', () => { isClosed = true })
  socket.on('error', () => {})
  socket.write(`${method} / HTTP/1.1\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n`)
  await vi.waitFor(() => expect(received.includes('\r\n\r\n')).toBe(true))
  const head = received.toString('latin1').split('\r\n\r\n')[0]
  return {
    socket, head,
    body: () => received.subarray(head.length + 4),
    isClosed: () => isClosed,
    /** The code of the close frame, which is the last one. */
    closeCode: async () => {
      await vi.waitFor(() => expect(received.subarray(head.length + 4).indexOf(0x88)).not.toBe(-1))
      const body = received.subarray(head.length + 4)
      return body.readUInt16BE(body.indexOf(0x88) + 2)
    }
  }
}

function frame(first: number, payload: Buffer | string = '', { isMasked = true, length }: { isMasked?: boolean; length?: Buffer } = {}): Buffer {
  const content = Buffer.from(payload)
  const mask = randomBytes(4)
  const size = length ?? (content.length < 126 ? Buffer.from([content.length]) : Buffer.from([126, content.length >> 8, content.length & 255]))
  if (isMasked) size[0] |= 0x80
  return Buffer.concat([Buffer.from([first]), size, ...(isMasked ? [mask, content.map((byte, i) => byte ^ mask[i & 3])] : [content])])
}

describe('handshake', () => {
  it('answers the key of the standard', async () => {
    const { head } = await raw()
    expect(head).toContain('101 Switching Protocols')
    expect(head).toContain('Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=')
  })

  it.each([
    ['another version', { 'Sec-WebSocket-Version': '8' }, '426'],
    ['no version', { 'Sec-WebSocket-Version': '' }, '426'],
    ['a short key', { 'Sec-WebSocket-Key': 'c2hvcnQ=' }, '400'],
    ['a key that is not base64', { 'Sec-WebSocket-Key': '!!!!!!!!!!!!!!!!!!!!!!==' }, '400'],
    ['another protocol', { Upgrade: 'h2c' }, '400']
  ])('refuses %s', async (_name, change, code) => {
    const { head, isClosed } = await raw({ ...HANDSHAKE, ...change })
    expect(head).toContain(`HTTP/1.1 ${code}`)
    await vi.waitFor(() => expect(isClosed()).toBe(true))
  })

  it('refuses another method', async () => {
    expect((await raw(HANDSHAKE, 'POST')).head).toContain('HTTP/1.1 400')
  })
})

describe('messages', () => {
  it('talks to the client of Node, in both directions and in every size', async () => {
    options.maxMessageBytes = 100_000
    const client = new WebSocket(`ws://127.0.0.1:${port}`)
    const received: string[] = []
    client.onmessage = ({ data }) => received.push(data as string)
    await new Promise((resolve) => { client.onopen = resolve })
    const texts = ['', 'olá, Ærinne', 'x'.repeat(125), 'x'.repeat(126), 'x'.repeat(65_535), 'x'.repeat(65_536)]
    onMessage.mockImplementation((text) => connection?.send(text))
    texts.forEach((text) => client.send(text))
    await vi.waitFor(() => expect(received).toHaveLength(texts.length))
    expect(received).toEqual(texts)
    client.close(4000, 'bye')
    await vi.waitFor(() => expect(onClose.mock.calls).toEqual([[4000]]))
  })

  it('says goodbye with the code of the app', async () => {
    const client = new WebSocket(`ws://127.0.0.1:${port}`)
    await new Promise((resolve) => { client.onopen = resolve })
    const closed = new Promise<CloseEvent>((resolve) => { client.onclose = resolve })
    connection?.close(4001, 'over')
    expect(await closed).toMatchObject({ code: 4001, reason: 'over', wasClean: true })
    expect(onClose.mock.calls).toEqual([[4001]])
  })

  it('joins fragments, with a ping between them, whatever the size of each packet', async () => {
    const { socket, body } = await raw()
    const bytes = Buffer.concat([frame(0x01, 'ab'), frame(0x89, 'hi'), frame(0x00, ''), frame(0x80, 'cd'), frame(0x81, 'next')])
    for (const byte of bytes) socket.write(Buffer.from([byte]))
    await vi.waitFor(() => expect(onMessage.mock.calls).toEqual([['abcd'], ['next']]))
    // The answer to the ping crosses the network on its own, and may arrive after the messages were read
    await vi.waitFor(() => expect(body()).toEqual(Buffer.from([0x8a, 2, ...Buffer.from('hi')])))
  })

  it('reads what came together with the handshake', async () => {
    const socket = connect(port, '127.0.0.1')
    sockets.push(socket)
    const request = `GET / HTTP/1.1\r\n${Object.entries(HANDSHAKE).map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n`
    socket.write(Buffer.concat([Buffer.from(request), frame(0x81, 'early')]))
    await vi.waitFor(() => expect(onMessage).toHaveBeenCalledWith('early'))
  })
})

describe('refuses, with the code of the standard', () => {
  it.each([
    ['a frame without mask', frame(0x81, 'a', { isMasked: false }), 1002],
    ['a reserved bit', frame(0xc1, 'a'), 1002],
    ['an unknown opcode', frame(0x83, 'a'), 1002],
    ['an unknown control opcode', frame(0x8b, 'a'), 1002],
    ['a continuation of nothing', frame(0x80, 'a'), 1002],
    ['a new message inside another', Buffer.concat([frame(0x01, 'a'), frame(0x81, 'b')]), 1002],
    ['a ping in fragments', frame(0x09, 'a'), 1002],
    ['a long ping', frame(0x89, 'a'.repeat(126)), 1002],
    ['a length written the long way', frame(0x81, 'a', { length: Buffer.from([126, 0, 1]) }), 1002],
    ['a length with the first bit', frame(0x81, '', { length: Buffer.from([127, 0x80, 0, 0, 0, 0, 1, 0, 0]) }), 1002],
    ['a close with one byte', frame(0x88, 'a'), 1002],
    ['a close with a reserved code', frame(0x88, Buffer.from([0x03, 0xee])), 1002],
    ['a close with broken text', frame(0x88, Buffer.from([0x03, 0xe8, 0xff])), 1007],
    ['binary data', frame(0x82, 'a'), 1003],
    ['text that is not UTF-8', frame(0x81, Buffer.from([0xc3, 0x28])), 1007],
    ['a big message, before it arrives', frame(0x81, '', { length: Buffer.from([126, 0x04, 0x01]) }), 1009],
    ['a big message in small fragments', Buffer.concat([frame(0x01, 'a'.repeat(600)), frame(0x80, 'a'.repeat(600))]), 1009]
  ])('%s', async (_name, bytes, code) => {
    const { socket, closeCode, isClosed } = await raw()
    socket.write(bytes)
    expect(await closeCode()).toBe(code)
    await vi.waitFor(() => expect(isClosed()).toBe(true), 2000)
    expect(onMessage).not.toHaveBeenCalled()
    // The other side closes first, and this one may know it a moment later
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), 2000)
  })
})

describe('dead connections', () => {
  it('drops who does not answer the ping, and keeps who does', async () => {
    options.heartbeatMs = 60
    const { isClosed } = await raw()
    await vi.waitFor(() => expect(isClosed()).toBe(true))
    expect(onClose.mock.calls).toEqual([[1006]])
    const client = new WebSocket(`ws://127.0.0.1:${port}`)
    await new Promise((resolve) => { client.onopen = resolve })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(client.readyState).toBe(WebSocket.OPEN)
    client.close()
  })

  it('drops who does not read', async () => {
    options.maxBufferedBytes = 100_000
    const { socket } = await raw()
    socket.pause()
    const text = 'x'.repeat(50_000)
    for (let i = 0; i < 2000 && connection?.isOpen; i++) {
      connection.send(text)
      if (i % 20 === 0) await new Promise((resolve) => setImmediate(resolve))
    }
    expect(connection?.isOpen).toBe(false)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not wait forever for the goodbye of the other side', async () => {
    const { isClosed } = await raw()
    connection?.close(1000)
    await vi.waitFor(() => expect(isClosed()).toBe(true), 2000)
  })
})
