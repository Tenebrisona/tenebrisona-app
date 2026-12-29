/** The line to the bridge of Tenebrisona. It comes back by itself, waiting longer each time. */

const FIRST_WAIT_MS = 1000
const MAX_WAIT_MS = 30_000
/** For how long the bridge refuses everybody after too many wrong tokens. */
const BLOCKED_WAIT_MS = 61_000
const ANSWER_MS = 5000

/** `onStatus` receives 'connected', 'disconnected', 'unauthorized' or 'blocked'; the last two do not try again. `onLobby` receives the version of the app and what may be opened. `onWhisper` receives a sound for one player, or its stop. */
export function createConnection({ port, token, client, moduleVersion, onState, onStatus, onWhisper, onLobby, WebSocket = globalThis.WebSocket }) {
  let socket = null
  let isConnected = false
  let isOver = false
  let attempts = 0
  let wait = 0
  let timer
  let lastId = 0
  const waiting = new Map()

  const settle = (id, error) => {
    const promise = waiting.get(id)
    if (!promise) return
    waiting.delete(id)
    clearTimeout(promise.timer)
    if (error) promise.reject(new Error(`Tenebrisona: ${error}`))
    else promise.resolve()
  }

  function receive(message) {
    if (message.type === 'state') {
      if (!isConnected) {
        isConnected = true
        attempts = 0
        onStatus('connected')
      }
      onState(message.state)
    } else if (message.type === 'lobby') onLobby?.(message)
    else if (message.type === 'whisper' || message.type === 'whisper.stop') onWhisper?.(message)
    else if (message.type === 'ack') settle(message.id)
    else if (message.type === 'error') {
      if (message.id !== undefined) settle(message.id, message.message ?? message.error)
      else if (message.error === 'too_many_attempts') wait = BLOCKED_WAIT_MS
      else if (message.error === 'unauthorized') {
        // Insisting would only make the bridge block this computer
        isOver = true
        onStatus('unauthorized')
      }
    }
  }

  function open() {
    wait = 0
    try {
      socket = new WebSocket(`ws://127.0.0.1:${port}/api/v1/ws`)
    } catch {
      // Safari refuses it from an https page
      isOver = true
      onStatus('blocked')
      return
    }
    socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', token, client, moduleVersion }))
    socket.onmessage = ({ data }) => receive(JSON.parse(data))
    socket.onclose = () => {
      for (const id of [...waiting.keys()]) settle(id, 'not_connected')
      const wasConnected = isConnected
      isConnected = false
      socket = null
      if (isOver) return
      if (wasConnected || attempts === 0) onStatus('disconnected')
      timer = setTimeout(open, wait || Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** attempts))
      attempts++
    }
  }
  open()

  return {
    get isConnected() { return isConnected },
    /** Resolves when Tenebrisona took the event, and rejects with the reason when it did not. */
    send(event) {
      if (!isConnected) return Promise.reject(new Error('Tenebrisona: not_connected'))
      const id = ++lastId
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject, timer: setTimeout(() => settle(id, 'timeout'), ANSWER_MS) })
        // An app before version 0.5 answers by `id`, which in newer events is of what they are about
        socket.send(JSON.stringify({ id, ...event, requestId: id }))
      })
    },
    /** The bytes of a sound. Its ticket works once. */
    async load(ticket) {
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/whisper/${ticket}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      if (!response.ok) throw new Error(`Tenebrisona: ${response.status}`)
      return response.arrayBuffer()
    },
    close() {
      isOver = true
      clearTimeout(timer)
      socket?.close(1000)
    }
  }
}
