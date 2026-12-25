/**
 * The sounds that only one player hears. The browser of the Keeper takes them from Tenebrisona and gives them to
 * the players that own the actor; the browser of each one plays them. Nothing here touches Foundry VTT.
 */

/** A multiple of 3, so that each piece is base64 without padding. A message this big passes in any server. */
export const PIECE_BYTES = 240_000
const MAX_BYTES = 8 * 1024 * 1024
const MAX_PIECES = Math.ceil(MAX_BYTES / PIECE_BYTES)
/** For the pieces that are still on the way. */
const PIECES_MS = 4500

/** Who hears what is of this actor: its players, and never a Keeper. */
export const listenersOf = (actor, users) => [...users].filter((user) => !user.isGM && user.active && actor.testUserPermission(user, 'OWNER'))

export function toPieces(buffer) {
  const bytes = new Uint8Array(buffer)
  const pieces = []
  for (let start = 0; start < bytes.length; start += PIECE_BYTES) {
    let binary = ''
    for (let at = start; at < Math.min(bytes.length, start + PIECE_BYTES); at += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(at, Math.min(at + 0x8000, start + PIECE_BYTES)))
    }
    pieces.push(btoa(binary))
  }
  return pieces
}

export function fromPieces(pieces) {
  const parts = pieces.map((piece) => Uint8Array.from(atob(piece), (char) => char.charCodeAt(0)))
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let at = 0
  for (const part of parts) {
    bytes.set(part, at)
    at += part.length
  }
  return bytes.buffer
}

/**
 * In the browser of the Keeper that speaks. `tell` writes to Tenebrisona, `deliver` to one user, and `load` brings a file.
 */
export function createWhisperRelay({ readActors, readUsers, tell, deliver, load }) {
  const ready = new Set()
  /** Of each sound, who has it and did not end it. */
  const cues = new Map()
  let shown = null

  const listening = (actor) => listenersOf(actor, readUsers()).filter(({ id }) => ready.has(id))
  const drop = (id, cue, userId) => {
    if (!cue.users.delete(userId) || cue.users.size > 0) return
    cues.delete(id)
    tell({ type: 'whisper.failed', cueId: id })
  }

  function refresh() {
    const users = new Map([...readUsers()].map((user) => [user.id, user]))
    for (const id of ready) if (!users.get(id)?.active) ready.delete(id)
    const actors = [...readActors()]
    for (const [id, cue] of cues) {
      const actor = actors.find(({ uuid }) => uuid === cue.externalId)
      const allowed = actor ? listening(actor).map((user) => user.id) : []
      for (const userId of [...cue.users]) {
        if (allowed.includes(userId)) continue
        if (users.get(userId)?.active) deliver(users.get(userId), { type: 'stop', id })
        drop(id, cue, userId)
      }
    }
    const externalIds = actors.filter((actor) => listening(actor).length > 0).map(({ uuid }) => uuid).slice(0, 100)
    if (JSON.stringify(externalIds) === shown) return
    shown = JSON.stringify(externalIds)
    tell({ type: 'whisper.presence', externalIds })
  }

  const halt = (id, cue) => {
    cues.delete(id)
    for (const user of readUsers()) if (cue.users.has(user.id)) deliver(user, { type: 'stop', id })
  }

  async function play({ id, externalId, code, seconds, file }) {
    const actor = [...readActors()].find(({ uuid }) => uuid === externalId)
    const users = actor ? listening(actor) : []
    if (users.length === 0) return tell({ type: 'whisper.failed', cueId: id })
    const cue = { externalId, users: new Set(users.map((user) => user.id)) }
    cues.set(id, cue)
    let pieces = []
    let shape
    if (file) {
      const { ticket, ...rest } = file
      try {
        pieces = toPieces(await load(ticket))
        shape = { ...rest, pieces: pieces.length }
      } catch (error) {
        console.warn(error.message)
        if (!code) {
          cues.delete(id)
          return tell({ type: 'whisper.failed', cueId: id })
        }
      }
    }
    for (const user of users) {
      // Stopped, or taken from this user, while the file came
      if (!cues.get(id)?.users.has(user.id)) continue
      deliver(user, { type: 'cue', id, externalId, code, seconds, file: shape })
      pieces.forEach((data, index) => deliver(user, { type: 'piece', id, index, data }))
    }
  }

  return {
    refresh,
    /** Tenebrisona came back, and knows nobody. */
    restart() {
      shown = null
      refresh()
    },
    /** Tenebrisona left, and what was playing is at its table now. */
    stopAll() {
      for (const [id, cue] of [...cues]) halt(id, cue)
    },
    /** From Tenebrisona. */
    receive(message) {
      if (message.type === 'whisper') return void play(message)
      const cue = cues.get(message.id)
      if (cue) halt(message.id, cue)
    },
    /** From the browser of a player. */
    hear(userId, { type, id }) {
      if (type === 'ready' || type === 'suspended') {
        if (type === 'ready') ready.add(userId)
        else ready.delete(userId)
        return refresh()
      }
      const cue = cues.get(id)
      if (!cue?.users.has(userId)) return
      if (type === 'failed') drop(id, cue, userId)
      else if (type === 'ack') tell({ type: 'whisper.ack', cueId: id })
      else if (type === 'ended') {
        cues.delete(id)
        tell({ type: 'whisper.ended', cueId: id })
      }
    }
  }
}

/**
 * In the browser of a player. `createPlayer` receives how to answer and how to load, and is only called with the
 * sound allowed. `owns` tells whether the actor is of who is here.
 */
export function createWhisperListener({ owns, answer, createPlayer }) {
  let player = null
  const files = new Map()

  const fileOf = (id) => {
    if (!files.has(id)) {
      const entry = { pieces: [], count: 0 }
      entry.promise = new Promise((resolve, reject) => Object.assign(entry, { resolve, reject }))
      entry.promise.catch(() => {})
      entry.timer = setTimeout(() => forget(id, new Error('late')), PIECES_MS)
      files.set(id, entry)
    }
    return files.get(id)
  }
  const forget = (id, error) => {
    const entry = files.get(id)
    if (!entry) return
    files.delete(id)
    clearTimeout(entry.timer)
    if (error) entry.reject(error)
  }
  const settle = (id, entry) => {
    if (entry.total === undefined || entry.count < entry.total) return
    entry.resolve(entry.pieces)
    forget(id)
  }

  return {
    /** The browser allowed the sound. */
    start() {
      player ??= createPlayer({
        say: answer,
        timeoutMs: PIECES_MS,
        load: (file, signal) => new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('stopped')))
          file.data.then(resolve, reject)
        })
      })
      answer({ type: 'ready' })
    },
    get isReady() { return player !== null },
    /** From the browser of a Keeper. */
    receive(message) {
      const { type, id } = message
      if (type === 'hello') {
        if (player) answer({ type: 'ready' })
      } else if (type === 'stop') {
        forget(id, new Error('stopped'))
        player?.stop(id)
      } else if (type === 'piece') {
        if (!player || !(message.index >= 0 && message.index < MAX_PIECES) || typeof message.data !== 'string') return
        const entry = fileOf(id)
        if (entry.pieces[message.index] === undefined) entry.count++
        entry.pieces[message.index] = message.data
        settle(id, entry)
      } else if (type === 'cue') {
        const { externalId, code, seconds, file } = message
        if (!player || !owns(externalId)) return answer({ type: 'failed', id })
        if (!file) return player.play({ id, code, seconds })
        const entry = fileOf(id)
        entry.total = file.pieces
        const data = entry.promise.then(fromPieces)
        data.catch(() => {})
        settle(id, entry)
        player.play({ id, code, seconds, file: { ...file, data } })
      }
    }
  }
}
