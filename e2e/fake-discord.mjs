/**
 * A pretend Discord in this computer, with what the bot uses of the real one: the REST address of the Gateway, the
 * Gateway itself, and a voice server that receives by UDP and opens each packet with AES-256-GCM.
 * It does not know the end-to-end encryption (DAVE): that part only runs against the real one.
 */
import { createDecipheriv, randomBytes } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

export const TOKEN = 'MTIzNDU2Nzg5MDEyMzQ1Njc4.GabcDE.a-pretend-token-that-opens-nothing'
export const BAD_TOKEN = 'MTIzNDU2Nzg5MDEyMzQ1Njc4.GabcDE.another-pretend-token-that-is-refused'
const ME = '111111111111111111'
const APPLICATION = '222222222222222222'
export const GUILD = '333333333333333333'
export const CHANNEL = '444444444444444444'
export const PRIVATE_CHANNEL = '555555555555555555'
export const OTHER_CHANNEL = '666666666666666666'
const SSRC = 4242
const CONNECT_AND_SPEAK = 1n << 20n | 1n << 21n
const VIEW = 1n << 10n

const guild = {
  id: GUILD, name: 'Miskatonic', owner_id: '999999999999999999', unavailable: false,
  roles: [{ id: GUILD, name: '@everyone', permissions: String(VIEW | CONNECT_AND_SPEAK) }],
  members: [{ user: { id: ME }, roles: [] }],
  voice_states: [],
  channels: [
    { id: '777777777777777777', type: 0, name: 'texto', position: 0, permission_overwrites: [] },
    { id: CHANNEL, type: 2, name: 'Mesa', position: 1, permission_overwrites: [] },
    { id: PRIVATE_CHANNEL, type: 2, name: 'Guardiões', position: 2, permission_overwrites: [{ id: GUILD, type: 0, allow: '0', deny: String(CONNECT_AND_SPEAK) }] },
    { id: OTHER_CHANNEL, type: 2, name: 'Biblioteca', position: 3, permission_overwrites: [] }
  ]
}

export async function startFakeDiscord() {
  /** What the bot sent, already opened. `at` is in milliseconds. */
  const packets = []
  /** The channel of each request of the bot to move, in order. Null is a goodbye. */
  const moves = []
  const problems = []
  const gateways = new Set()
  const voices = new Set()
  let sequence = 0
  let refusesConnections = false

  const udp = createSocket('udp4')
  await new Promise((resolve) => udp.bind(0, '127.0.0.1', resolve))
  const secret = randomBytes(32)
  udp.on('message', (message, from) => {
    if (message.length === 74 && message.readUInt16BE(0) === 1) {
      const answer = Buffer.alloc(74)
      answer.writeUInt16BE(2, 0)
      answer.writeUInt16BE(70, 2)
      answer.writeUInt32BE(SSRC, 4)
      answer.write(from.address, 8)
      answer.writeUInt16BE(from.port, 72)
      return udp.send(answer, from.port, from.address)
    }
    // The proof of life of the UDP socket
    if (message.length === 8) return udp.send(message, from.port, from.address)
    const header = message.subarray(0, 12)
    const nonce = Buffer.concat([message.subarray(-4), Buffer.alloc(8)])
    const opening = createDecipheriv('aes-256-gcm', secret, nonce)
    opening.setAAD(header)
    opening.setAuthTag(message.subarray(-20, -4))
    try {
      const opus = Buffer.concat([opening.update(message.subarray(12, -20)), opening.final()])
      packets.push({ at: performance.now(), sequence: header.readUInt16BE(2), timestamp: header.readUInt32BE(4), opus })
    } catch (error) {
      problems.push(String(error))
    }
  })

  const server = createServer((request, response) => {
    const isKnown = request.headers.authorization === `Bot ${TOKEN}`
    if (refusesConnections) return request.socket.destroy()
    response.setHeader('content-type', 'application/json')
    if (!isKnown) {
      response.statusCode = 401
      return response.end(JSON.stringify({ message: '401: Unauthorized', code: 0 }))
    }
    if (request.url === '/api/v10/gateway/bot') {
      return response.end(JSON.stringify({
        url: `ws://127.0.0.1:${server.address().port}/gateway`, shards: 1,
        session_start_limit: { total: 1000, remaining: 999, reset_after: 1000, max_concurrency: 1 }
      }))
    }
    problems.push(`${request.method} ${request.url}`)
    response.statusCode = 404
    response.end('{}')
  })
  const sockets = new WebSocketServer({ noServer: true })
  server.on('upgrade', (request, socket, head) => {
    if (refusesConnections) return socket.destroy()
    sockets.handleUpgrade(request, socket, head, (ws) => (request.url.startsWith('/gateway') ? openGateway(ws) : openVoice(ws)))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()

  const dispatch = (ws, t, d) => ws.send(JSON.stringify({ op: 0, s: ++sequence, t, d }))
  const voiceState = (channel_id, change = {}) => ({
    guild_id: GUILD, channel_id, user_id: ME, session_id: 'voice-session', deaf: false, mute: false, self_deaf: true, self_mute: false,
    self_video: false, suppress: false, request_to_speak_timestamp: null, ...change
  })
  const everywhere = (t, d) => gateways.forEach((ws) => dispatch(ws, t, d))

  function openGateway(ws) {
    ws.on('close', () => gateways.delete(ws))
    ws.on('message', (data) => {
      const { op, d } = JSON.parse(data)
      if (op === 1) return ws.send(JSON.stringify({ op: 11 }))
      if (op === 2 || op === 6) {
        gateways.add(ws)
        if (op === 6) return dispatch(ws, 'RESUMED', {})
        // Servers and voice states, and nothing that asks for a permission in the Developer Portal
        if (d.intents !== (1 | 1 << 7)) problems.push(`intents ${d.intents}`)
        dispatch(ws, 'READY', {
          v: 10, user: { id: ME, username: 'Azathoth', discriminator: '0', avatar: null, bot: true }, guilds: [{ id: GUILD, unavailable: true }],
          session_id: 'session', resume_gateway_url: `ws://127.0.0.1:${port}/gateway`, application: { id: APPLICATION, flags: 0 }, shard: [0, 1]
        })
        dispatch(ws, 'GUILD_CREATE', guild)
      }
      if (op === 4) {
        moves.push(d.channel_id)
        dispatch(ws, 'VOICE_STATE_UPDATE', voiceState(d.channel_id))
        if (d.channel_id) dispatch(ws, 'VOICE_SERVER_UPDATE', { token: 'voice-token', guild_id: GUILD, endpoint: `127.0.0.1:${port}/voice` })
      }
    })
    ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 1000 } }))
  }

  function openVoice(ws) {
    voices.add(ws)
    ws.on('close', () => voices.delete(ws))
    const say = (op, d) => ws.send(JSON.stringify({ op, d }))
    ws.on('message', (data, isBinary) => {
      if (isBinary) return
      const { op, d } = JSON.parse(data)
      if (op === 0) {
        if (!(d.max_dave_protocol_version >= 1)) problems.push('the bot does not offer DAVE')
        say(2, { ssrc: SSRC, ip: '127.0.0.1', port: udp.address().port, modes: ['aead_aes256_gcm_rtpsize', 'aead_xchacha20_poly1305_rtpsize'] })
      }
      if (op === 1) {
        if (d.data.mode !== 'aead_aes256_gcm_rtpsize') problems.push(`mode ${d.data.mode}`)
        say(4, { mode: d.data.mode, secret_key: [...secret], dave_protocol_version: 0 })
      }
      if (op === 3) say(6, { t: d.t })
      if (op === 7) say(9, null)
    })
    say(8, { heartbeat_interval: 1000 })
  }

  return {
    api: `http://127.0.0.1:${port}/api`,
    packets, moves, problems,
    isOnline: () => gateways.size > 0,
    /** Somebody of the server disconnects the bot. */
    kick: () => {
      everywhere('VOICE_STATE_UPDATE', voiceState(null))
      voices.forEach((ws) => ws.close(4014))
    },
    mute: (mute) => everywhere('VOICE_STATE_UPDATE', voiceState(CHANNEL, { mute })),
    /** The internet of the Keeper falls, or is back. */
    setDown: (isDown) => {
      refusesConnections = isDown
      if (isDown) [...gateways, ...voices].forEach((ws) => ws.terminate())
    },
    close: async () => {
      sockets.clients.forEach((ws) => ws.terminate())
      udp.close()
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  }
}
