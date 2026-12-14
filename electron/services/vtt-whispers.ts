/**
 * Private whispers for who plays by the virtual tabletop. The bridge only reaches the browser of the Keeper, so the
 * module there passes each cue on, and only to the players that own the actor; it also tells here who can listen.
 * As with the phones, what leaves the app has neutral codes and no title.
 */
import { randomBytes } from 'node:crypto'
import type { WhisperCue, WhisperLoss, WhisperReceipt } from '../../src/shared/types/whisper.types.js'
import type { PhoneFile } from './whisper-protocol.js'
import { prepareCue } from './whisper-sound.js'
import type { FileCue, WhisperSound } from './whisper-sound.js'

/** What the tabletop receives, besides the state. */
export type VttWhisperMessage =
  | { type: 'whisper'; id: string; externalId: string; code?: string; seconds?: number; trajectory?: PhoneFile['trajectory']; file?: PhoneFile }
  | { type: 'whisper.stop'; id: string }

/** The file crosses the internet from the computer of the Keeper: more than this takes too long. */
export const MAX_ONLINE_FILE_BYTES = 8 * 1024 * 1024
const CODE_ACK_MS = 2500
const FILE_ACK_MS = 6000
/** A slow connection still gets a big file, and the Keeper waits no longer than the size asks: 38 s for the biggest. */
const BYTES_PER_MS = 256
const TICKET_MS = 30_000
const MAX_CUES = 32
const MAX_ACTORS = 100
const MAX_ID_LENGTH = 100
const STOPPED: WhisperReceipt = { cueId: null, wasStopped: true }

interface Cue<Client> {
  id: string
  investigatorId: number
  externalId: string
  client: Client
  /** Null once it started. */
  answer: ((receipt: WhisperReceipt) => void) | null
  timer: NodeJS.Timeout
}

export interface VttWhispersOptions<Client> {
  tell: (client: Client, message: VttWhisperMessage) => void
  /** The actor of each investigator of the open session. */
  readActors: () => readonly { id: number; externalId: string | null }[]
  findSound: (cue: FileCue) => WhisperSound | null
  /** Somebody can listen or no longer can, or a sound started or ended. */
  onChange: () => void
  onLost: (loss: WhisperLoss) => void
  now: () => number
}

export interface VttWhispers<Client> {
  /** What the tabletop said. False when it is not from the module. */
  take: (client: Client, message: Record<string, unknown>) => boolean
  leave: (client: Client) => void
  /** The actors of the session changed. */
  sync: () => void
  /** Who can listen now. */
  listeners: () => { investigatorId: number; isPlaying: boolean }[]
  send: (investigatorId: number, cue: WhisperCue) => Promise<WhisperReceipt>
  stop: (investigatorId: number, cueId?: string) => void
  /** The file of a ticket, which works once and while its cue lasts. */
  redeem: (ticket: string) => WhisperSound | null
}

export function createVttWhispers<Client extends object>({
  tell, readActors, findSound, onChange, onLost, now
}: VttWhispersOptions<Client>): VttWhispers<Client> {
  /** The actors that each tabletop reaches. */
  const reach = new Map<Client, ReadonlySet<string>>()
  const cues = new Map<string, Cue<Client>>()
  const tickets = new Map<string, { cueId: string; file: FileCue; expiresAt: number }>()
  let shown = '[]'

  const actorOf = (investigatorId: number) => readActors().find(({ id }) => id === investigatorId)?.externalId ?? null
  const clientOf = (externalId: string) => [...reach].find(([, actors]) => actors.has(externalId))?.[0]
  const listeners = () => readActors().flatMap(({ id, externalId }) => (externalId === null || !clientOf(externalId) ? [] : [{
    investigatorId: id,
    isPlaying: [...cues.values()].some(({ investigatorId, answer }) => investigatorId === id && answer === null)
  }]))
  const tellChange = () => {
    const next = JSON.stringify(listeners())
    if (next === shown) return
    shown = next
    onChange()
  }

  const end = (cue: Cue<Client>, receipt: WhisperReceipt = { cueId: null }) => {
    clearTimeout(cue.timer)
    cues.delete(cue.id)
    for (const [ticket, { cueId }] of tickets) if (cueId === cue.id) tickets.delete(ticket)
    cue.answer?.(receipt)
    tellChange()
  }
  const halt = (cue: Cue<Client>, receipt?: WhisperReceipt) => {
    tell(cue.client, { type: 'whisper.stop', id: cue.id })
    end(cue, receipt)
  }
  /** Nobody hears it any more: the table has to know. */
  const lose = (cue: Cue<Client>) => {
    const wasHeard = cue.answer === null
    end(cue)
    if (wasHeard) onLost({ investigatorId: cue.investigatorId, cueId: cue.id })
  }
  const dropUnreachable = () => {
    for (const cue of [...cues.values()]) {
      if (actorOf(cue.investigatorId) === cue.externalId && reach.get(cue.client)?.has(cue.externalId)) continue
      if (reach.has(cue.client)) tell(cue.client, { type: 'whisper.stop', id: cue.id })
      lose(cue)
    }
    tellChange()
  }

  return {
    take: (client, { type, externalIds, cueId }) => {
      if (type === 'whisper.presence') {
        if (!Array.isArray(externalIds) || externalIds.length > MAX_ACTORS) return false
        if (!externalIds.every((id): id is string => typeof id === 'string' && id !== '' && id.length <= MAX_ID_LENGTH)) return false
        reach.set(client, new Set(externalIds))
        dropUnreachable()
        return true
      }
      if (type !== 'whisper.ack' && type !== 'whisper.failed' && type !== 'whisper.ended') return false
      const cue = typeof cueId === 'string' ? cues.get(cueId) : undefined
      // It may be over here already, and that is no mistake of who sent it
      if (!cue || cue.client !== client) return typeof cueId === 'string'
      if (type === 'whisper.failed') lose(cue)
      else if (type === 'whisper.ended') end(cue)
      else if (cue.answer) {
        clearTimeout(cue.timer)
        cue.answer({ cueId: cue.id })
        cue.answer = null
        tellChange()
      }
      return true
    },
    leave: (client) => {
      if (reach.delete(client)) dropUnreachable()
    },
    sync: dropUnreachable,
    listeners,
    send: async (investigatorId, whisper) => {
      const externalId = actorOf(investigatorId)
      const client = externalId === null ? undefined : clientOf(externalId)
      const prepared = client && prepareCue(whisper, findSound, MAX_ONLINE_FILE_BYTES)
      if (externalId === null || !client || !prepared) return { cueId: null }
      const { file, code } = prepared
      return new Promise((resolve) => {
        const cue: Cue<Client> = {
          id: randomBytes(9).toString('base64url'), investigatorId, externalId, client, answer: resolve,
          timer: setTimeout(() => halt(cue), file ? FILE_ACK_MS + file.bytes / BYTES_PER_MS : CODE_ACK_MS)
        }
        if (cues.size >= MAX_CUES) halt(cues.values().next().value!)
        cues.set(cue.id, cue)
        const ticket = randomBytes(24).toString('base64url')
        if (file) tickets.set(ticket, { cueId: cue.id, file: file.cue, expiresAt: now() + TICKET_MS })
        tell(client, { type: 'whisper', id: cue.id, externalId, ...code, ...(file && { file: { ticket, ...file.playback } }) })
      })
    },
    stop: (investigatorId, cueId) => {
      for (const cue of [...cues.values()]) {
        if (cue.investigatorId === investigatorId && (cueId === undefined || cue.id === cueId)) halt(cue, STOPPED)
      }
    },
    redeem: (ticket) => {
      const found = tickets.get(ticket)
      tickets.delete(ticket)
      return found && now() < found.expiresAt ? findSound(found.file) : null
    }
  }
}
