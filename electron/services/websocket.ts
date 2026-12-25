/**
 * The server side of WebSocket (RFC 6455) over the `upgrade` event of node:http, only for
 * text messages and without extensions. Who calls it checks the path, Host and Origin first.
 */
import { isUtf8 } from 'node:buffer'
import { createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'

const HANDSHAKE_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const MAX_CONTROL_BYTES = 125
/** How long the other side has to answer a close. */
const CLOSE_GRACE_MS = 1000

const Opcode = { continuation: 0x0, text: 0x1, binary: 0x2, close: 0x8, ping: 0x9, pong: 0xa } as const

export const CloseCode = {
  goingAway: 1001, protocolError: 1002, unsupported: 1003, noStatus: 1005, abnormal: 1006,
  invalidData: 1007, policy: 1008, tooBig: 1009
} as const

export interface WebSocketOptions {
  /** Of a whole message, with all its fragments. */
  maxMessageBytes: number
  /** Who reads too slowly and lets more than this pile up is dropped. */
  maxBufferedBytes?: number
  /** A connection that is silent for a whole interval after a ping is dead. */
  heartbeatMs?: number
  onMessage: (text: string) => void
  /** Called once, whoever closed it. */
  onClose: (code: number) => void
}

export interface WebSocketConnection {
  readonly isOpen: boolean
  send: (text: string) => void
  close: (code: number, reason?: string) => void
  /** Without a goodbye. */
  terminate: () => void
}

/** Refuses an upgrade, and closes the socket. */
export function refuseUpgrade(socket: Duplex, status: string, headers: Record<string, string> = {}, body = ''): void {
  const lines = Object.entries({ Connection: 'close', 'Content-Length': String(Buffer.byteLength(body)), ...headers })
  socket.on('error', () => {})
  socket.end(`HTTP/1.1 ${status}\r\n${lines.map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n${body}`, () => socket.destroy())
}

const hasToken = (header: string | undefined, token: string) =>
  (header ?? '').toLowerCase().split(',').some((part) => part.trim() === token)

/** The answer to the key of the client, or null when it is not 16 bytes in base64. */
function acceptKey(key: string | undefined): string | null {
  if (!key || !/^[A-Za-z0-9+/]{22}==$/.test(key)) return null
  return createHash('sha1').update(key + HANDSHAKE_GUID).digest('base64')
}

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const { length } = payload
  let header: Buffer
  if (length < 126) header = Buffer.from([0x80 | opcode, length])
  else if (length < 65_536) {
    header = Buffer.from([0x80 | opcode, 126, 0, 0])
    header.writeUInt16BE(length, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x80 | opcode
    header[1] = 127
    header.writeBigUInt64BE(BigInt(length), 2)
  }
  return Buffer.concat([header, payload])
}

const isValidCloseCode = (code: number) =>
  (code >= 1000 && code <= 1014 && ![1004, 1005, 1006].includes(code)) || (code >= 3000 && code <= 4999)

class ProtocolFailure extends Error {
  readonly code: number
  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

interface Frame {
  isFinal: boolean
  opcode: number
  payload: Buffer
  /** Bytes that it took from the buffer. */
  size: number
}

/** The first frame of the buffer, or null while it is not complete. The size is refused before the content arrives. */
function readFrame(buffer: Buffer, maxPayload: number): Frame | null {
  if (buffer.length < 2) return null
  const isFinal = (buffer[0] & 0x80) !== 0
  const opcode = buffer[0] & 0x0f
  if (buffer[0] & 0x70) throw new ProtocolFailure(CloseCode.protocolError, 'reserved bits')
  if (!(Object.values(Opcode) as number[]).includes(opcode)) throw new ProtocolFailure(CloseCode.protocolError, 'unknown opcode')
  if (!(buffer[1] & 0x80)) throw new ProtocolFailure(CloseCode.protocolError, 'frame without mask')

  let length = buffer[1] & 0x7f
  const isControl = opcode >= Opcode.close
  if (isControl && (!isFinal || length > MAX_CONTROL_BYTES)) throw new ProtocolFailure(CloseCode.protocolError, 'invalid control frame')
  let offset = 2
  if (length === 126) {
    if (buffer.length < 4) return null
    length = buffer.readUInt16BE(2)
    if (length < 126) throw new ProtocolFailure(CloseCode.protocolError, 'invalid length')
    offset = 4
  } else if (length === 127) {
    if (buffer.length < 10) return null
    const long = buffer.readBigUInt64BE(2)
    if (long < 65_536n || long >> 63n) throw new ProtocolFailure(CloseCode.protocolError, 'invalid length')
    length = Number(long)
    offset = 10
  }
  if (!isControl && length > maxPayload) throw new ProtocolFailure(CloseCode.tooBig, 'message too big')

  const size = offset + 4 + length
  if (buffer.length < size) return null
  const mask = buffer.subarray(offset, offset + 4)
  const payload = Buffer.from(buffer.subarray(offset + 4, size))
  for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3]
  return { isFinal, opcode, payload, size }
}

/** Answers the handshake. Null when it was not a valid one, and the socket is already refused. */
export function acceptWebSocket(
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  { maxMessageBytes, maxBufferedBytes = 256 * 1024, heartbeatMs = 5000, onMessage, onClose }: WebSocketOptions
): WebSocketConnection | null {
  const { headers } = request
  const accept = acceptKey(headers['sec-websocket-key'])
  if (request.method !== 'GET' || request.httpVersion !== '1.1' || !hasToken(headers.upgrade, 'websocket') ||
    !hasToken(headers.connection, 'upgrade') || accept === null) {
    refuseUpgrade(socket, '400 Bad Request')
    return null
  }
  if (headers['sec-websocket-version'] !== '13') {
    refuseUpgrade(socket, '426 Upgrade Required', { 'Sec-WebSocket-Version': '13' })
    return null
  }

  let state: 'open' | 'closing' | 'closed' = 'open'
  let closeCode: number = CloseCode.abnormal
  let pending: Buffer = head
  let fragments: Buffer[] | null = null
  let fragmentBytes = 0
  let isAlive = true
  let graceTimer: NodeJS.Timeout | undefined

  const finish = () => {
    if (state === 'closed') return
    state = 'closed'
    clearInterval(heartbeat)
    clearTimeout(graceTimer)
    socket.destroy()
    onClose(closeCode)
  }
  const write = (opcode: number, payload: Buffer) => {
    socket.write(encodeFrame(opcode, payload))
    if (socket.writableLength > maxBufferedBytes) finish()
  }
  const close = (code: number, reason = '') => {
    if (state !== 'open') return
    state = 'closing'
    closeCode = code
    const payload = Buffer.alloc(code === CloseCode.noStatus ? 0 : 2 + Buffer.byteLength(reason))
    if (payload.length > 0) {
      payload.writeUInt16BE(code)
      payload.write(reason, 2)
    }
    graceTimer = setTimeout(finish, CLOSE_GRACE_MS)
    write(Opcode.close, payload)
  }

  const receiveClose = (payload: Buffer) => {
    if (state === 'closing') return finish()
    let code: number = CloseCode.noStatus
    if (payload.length > 0) {
      code = payload.length === 1 ? 0 : payload.readUInt16BE(0)
      if (!isValidCloseCode(code)) throw new ProtocolFailure(CloseCode.protocolError, 'invalid close code')
      if (!isUtf8(payload.subarray(2))) throw new ProtocolFailure(CloseCode.invalidData, 'invalid text')
    }
    close(code)
    // The goodbye leaves before the socket closes
    if (socket.writable) socket.end(finish)
    else finish()
  }

  const receive = ({ isFinal, opcode, payload }: Frame) => {
    if (opcode === Opcode.close) return receiveClose(payload)
    // After our goodbye, only the answer to it matters
    if (state !== 'open' || opcode === Opcode.pong) return
    if (opcode === Opcode.ping) return write(Opcode.pong, payload)
    if (opcode === Opcode.binary) throw new ProtocolFailure(CloseCode.unsupported, 'only text')
    if ((opcode === Opcode.continuation) !== (fragments !== null)) {
      throw new ProtocolFailure(CloseCode.protocolError, 'fragments out of order')
    }
    fragments ??= []
    // Empty fragments never end, and would pile up without reaching the limit
    if (payload.length > 0) fragments.push(payload)
    fragmentBytes += payload.length
    if (!isFinal) return
    const message = Buffer.concat(fragments)
    fragments = null
    fragmentBytes = 0
    if (!isUtf8(message)) throw new ProtocolFailure(CloseCode.invalidData, 'invalid text')
    onMessage(message.toString('utf8'))
  }

  const read = () => {
    try {
      while (state !== 'closed') {
        const frame = readFrame(pending, maxMessageBytes - fragmentBytes)
        if (!frame) return
        pending = pending.subarray(frame.size)
        receive(frame)
      }
    } catch (error) {
      if (!(error instanceof ProtocolFailure)) throw error
      if (state === 'closing') return finish()
      close(error.code, error.message)
      // What comes next cannot be understood: it is thrown away until the socket closes
      pending = Buffer.alloc(0)
      socket.off('data', receiveData)
      socket.resume()
      if (state !== 'closed') socket.end()
    }
  }
  const receiveData = (chunk: Buffer) => {
    isAlive = true
    pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk])
    read()
  }

  const heartbeat = setInterval(() => {
    if (!isAlive) return finish()
    isAlive = false
    if (state === 'open') write(Opcode.ping, Buffer.alloc(0))
  }, heartbeatMs)

  socket.on('error', finish)
  socket.on('end', finish)
  socket.on('close', finish)
  socket.on('data', receiveData)
  if ('setNoDelay' in socket) (socket as { setNoDelay: () => void }).setNoDelay()
  if ('setTimeout' in socket) (socket as { setTimeout: (ms: number) => void }).setTimeout(0)
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
  // After the caller has the connection
  if (pending.length > 0) queueMicrotask(read)

  return {
    get isOpen() { return state === 'open' },
    send: (text) => {
      if (state === 'open') write(Opcode.text, Buffer.from(text))
    },
    close,
    terminate: finish
  }
}
