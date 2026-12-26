import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PIECE_BYTES, createWhisperListener, createWhisperRelay, fromPieces, listenersOf, toPieces } from './whispers.mjs'

const user = (id, extra) => ({ id, isGM: false, active: true, ...extra })
const actorOf = (uuid, ...owners) => ({ uuid, testUserPermission: (user, level) => level === 'OWNER' && (user.isGM || owners.includes(user.id)) })

it('is heard by the players that own the actor, and never by a Keeper', () => {
  const users = [user('gm', { isGM: true }), user('ana'), user('rui'), user('off', { active: false })]
  expect(listenersOf(actorOf('Actor.a', 'ana', 'off'), users).map(({ id }) => id)).toEqual(['ana'])
})

it('cuts a file in pieces and joins it again', () => {
  for (const size of [0, 1, PIECE_BYTES, PIECE_BYTES * 2 + 5]) {
    const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 7) % 256)
    const pieces = toPieces(bytes.buffer)
    expect(pieces).toHaveLength(Math.ceil(size / PIECE_BYTES))
    expect(Buffer.compare(Buffer.from(fromPieces(pieces)), Buffer.from(bytes))).toBe(0)
  }
})

describe('the browser of the Keeper', () => {
  let users, actors, told, sent, relay
  const load = vi.fn(async () => new Uint8Array(PIECE_BYTES + 1).buffer)
  beforeEach(() => {
    users = [user('gm', { isGM: true }), user('ana'), user('bia'), user('rui')]
    actors = [actorOf('Actor.a', 'ana', 'bia'), actorOf('Actor.r', 'rui')]
    told = []
    sent = []
    load.mockClear()
    relay = createWhisperRelay({
      readActors: () => actors, readUsers: () => users, tell: (message) => told.push(message),
      deliver: ({ id: to }, { type, id }) => sent.push([to, type, id]), load
    })
    relay.restart()
    for (const { id } of users) if (id !== 'gm') relay.hear(id, { type: 'ready' })
  })
  const cue = { type: 'whisper', id: 'c1', externalId: 'Actor.a', code: 'a1' }

  it('tells only what changes in who listens', () => {
    expect(told.map(({ externalIds }) => externalIds)).toEqual([[], ['Actor.a'], ['Actor.a', 'Actor.r']])
    relay.hear('rui', { type: 'suspended' })
    actors[0] = actorOf('Actor.a')
    relay.refresh()
    expect(told.slice(3).map(({ externalIds }) => externalIds)).toEqual([['Actor.a'], []])
    relay.restart()
    expect(told.at(-1)).toEqual({ type: 'whisper.presence', externalIds: [] })
  })

  it('gives a sound to every owner and to nobody else, and is over with the last end', () => {
    relay.receive(cue)
    expect(sent).toEqual([['ana', 'cue', 'c1'], ['bia', 'cue', 'c1']])
    told.length = 0
    relay.hear('rui', { type: 'ended', id: 'c1' })
    expect(told).toEqual([])
    relay.hear('ana', { type: 'ack', id: 'c1' })
    relay.hear('ana', { type: 'ended', id: 'c1' })
    expect(told).toEqual([{ type: 'whisper.ack', cueId: 'c1' }])
    // Who still hears it can still be stopped, and leaving is not a failure after somebody heard it all
    relay.hear('bia', { type: 'failed', id: 'c1' })
    expect(told.slice(1)).toEqual([{ type: 'whisper.ended', cueId: 'c1' }])
  })

  it('fails only when nobody is left, whoever leaves, and stops who may no longer hear it', () => {
    relay.receive(cue)
    told.length = 0
    relay.hear('ana', { type: 'failed', id: 'c1' })
    expect(told).toEqual([])
    actors[0] = actorOf('Actor.a', 'ana')
    relay.refresh()
    expect(sent.at(-1)).toEqual(['bia', 'stop', 'c1'])
    expect(told).toEqual([{ type: 'whisper.failed', cueId: 'c1' }])
    told.length = 0
    relay.receive({ ...cue, id: 'c2', externalId: 'Actor.gone' })
    expect(told).toEqual([{ type: 'whisper.failed', cueId: 'c2' }])
  })

  it('sends a file in pieces, and nothing of it once stopped', async () => {
    const file = { ticket: 't', startMs: 0 }
    relay.receive({ ...cue, externalId: 'Actor.r', file })
    await vi.waitFor(() => expect(sent.map(([to, type]) => `${to} ${type}`)).toEqual(['rui cue', 'rui piece', 'rui piece']))
    sent.length = 0
    relay.receive({ ...cue, id: 'c3', externalId: 'Actor.r', file })
    relay.receive({ type: 'whisper.stop', id: 'c3' })
    await load.mock.results.at(-1).value
    await Promise.resolve()
    expect(sent).toEqual([['rui', 'stop', 'c3']])
  })

  it('passes on the numbers of a sound, of its file and of its code', async () => {
    const deliver = vi.fn()
    relay = createWhisperRelay({ readActors: () => actors, readUsers: () => users, tell: () => {}, load, deliver })
    relay.hear('rui', { type: 'ready' })
    const trajectory = [{ x: 1 }, { x: 2 }]
    relay.receive({ ...cue, externalId: 'Actor.r', trajectory, file: { ticket: 't', trajectory } })
    await vi.waitFor(() => expect(deliver).toHaveBeenCalled())
    expect(deliver.mock.calls[0][1]).toMatchObject({ type: 'cue', trajectory, file: { trajectory, pieces: 2 } })
  })

  it('waits for each piece to arrive, and sends no more of them once stopped', async () => {
    let arrive
    const pieces = []
    relay = createWhisperRelay({
      readActors: () => actors, readUsers: () => users, tell: () => {}, load,
      deliver: (_user, { type, index }) => type === 'piece' ? new Promise((resolve) => { pieces.push(index); arrive = resolve }) : undefined
    })
    relay.hear('rui', { type: 'ready' })
    relay.receive({ ...cue, externalId: 'Actor.r', file: { ticket: 't' } })
    await vi.waitFor(() => expect(pieces).toEqual([0]))
    relay.receive({ type: 'whisper.stop', id: 'c1' })
    arrive()
    await new Promise((resolve) => setTimeout(resolve))
    expect(pieces).toEqual([0])
  })

  it('leaves the code when the file does not come, or gives up without one', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    load.mockRejectedValue(new Error('404'))
    relay.receive({ ...cue, externalId: 'Actor.r', file: { ticket: 't' } })
    await vi.waitFor(() => expect(sent).toEqual([['rui', 'cue', 'c1']]))
    told.length = 0
    relay.receive({ ...cue, id: 'c2', code: undefined, externalId: 'Actor.r', file: { ticket: 't' } })
    await vi.waitFor(() => expect(told).toEqual([{ type: 'whisper.failed', cueId: 'c2' }]))
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('silences everybody when Tenebrisona leaves', () => {
    relay.receive(cue)
    sent.length = 0
    relay.stopAll()
    expect(sent).toEqual([['ana', 'stop', 'c1'], ['bia', 'stop', 'c1']])
  })
})

describe('the browser of a player', () => {
  const said = []
  const player = { play: vi.fn(), stop: vi.fn() }
  let options, listener
  beforeEach(() => {
    vi.useFakeTimers()
    said.length = 0
    player.play.mockClear()
    player.stop.mockClear()
    listener = createWhisperListener({
      owns: (id) => id === 'Actor.a', answer: (message) => said.push(message), createPlayer: (given) => { options = given; return player }
    })
  })
  afterEach(() => vi.useRealTimers())
  const pieces = toPieces(new Uint8Array(PIECE_BYTES + 9).buffer)
  const cue = { type: 'cue', id: 'c1', externalId: 'Actor.a', code: 'b1', seconds: 6, file: { pieces: 2, pan: 0.5 } }
  const loaded = (signal = new AbortController().signal) => options.load(player.play.mock.calls[0][0].file, signal)

  it('plays nothing before the sound is allowed, and nothing of the actor of another player', () => {
    listener.receive({ type: 'hello' })
    expect(said).toEqual([])
    listener.receive(cue)
    listener.start()
    listener.receive({ ...cue, externalId: 'Actor.r' })
    expect(said).toEqual([{ type: 'failed', id: 'c1' }, { type: 'ready' }, { type: 'failed', id: 'c1' }])
    expect(player.play).not.toHaveBeenCalled()
  })

  it('gives the numbers of a sound to the player', () => {
    const trajectory = [{ x: 1 }, { x: 2 }]
    listener.start()
    listener.receive({ ...cue, trajectory, file: { ...cue.file, trajectory } })
    listener.receive({ ...cue, id: 'c2', trajectory, file: undefined })
    expect(player.play).toHaveBeenNthCalledWith(1, expect.objectContaining({ trajectory, file: expect.objectContaining({ trajectory }) }))
    expect(player.play).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'c2', trajectory }))
  })

  it('joins the pieces in whatever order they come', async () => {
    listener.start()
    listener.receive({ type: 'piece', id: 'c1', index: 1, data: pieces[1] })
    listener.receive(cue)
    expect(player.play).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', code: 'b1', seconds: 6 }))
    listener.receive({ type: 'piece', id: 'c1', index: 1, data: pieces[1] })
    listener.receive({ type: 'piece', id: 'c1', index: 0, data: pieces[0] })
    expect((await loaded()).byteLength).toBe(PIECE_BYTES + 9)
  })

  it('waits for a slow file while its pieces come', async () => {
    listener.start()
    listener.receive(cue)
    const file = loaded()
    for (const index of [0, 1]) {
      vi.advanceTimersByTime(4000)
      listener.receive({ type: 'piece', id: 'c1', index, data: pieces[index] })
    }
    expect((await file).byteLength).toBe(PIECE_BYTES + 9)
  })

  it('stops waiting when it is stopped, when the player gives up, and when a piece never comes', async () => {
    listener.start()
    listener.receive(cue)
    const abort = new AbortController()
    const given = expect(loaded(abort.signal)).rejects.toThrow('stopped')
    abort.abort()
    await given
    const late = expect(loaded()).rejects.toThrow('late')
    vi.advanceTimersByTime(5000)
    await late
    player.play.mockClear()
    listener.receive({ ...cue, id: 'c2' })
    const stopped = expect(loaded()).rejects.toThrow('stopped')
    listener.receive({ type: 'stop', id: 'c2' })
    await stopped
    expect(player.stop).toHaveBeenCalledWith('c2')
  })
})
