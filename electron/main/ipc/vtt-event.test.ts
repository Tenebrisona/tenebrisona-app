import { describe, expect, it } from 'vitest'
import { parseVttEvent } from './vtt-event.js'

const who = { externalId: 'a1', characterName: 'Harvey' }

describe('parseVttEvent', () => {
  it.each([
    { type: 'party.sync', members: [who] },
    { type: 'party.sync', members: [{ ...who, isDead: true }] },
    { type: 'sanity.mythos', ...who, mythos: 0 },
    { type: 'sanity.temporary_end', ...who },
    { type: 'sanity.indefinite_end', ...who },
    { type: 'sanity.day_end', externalId: 'a1' },
    { type: 'investigator.status', ...who, isDead: false },
    { type: 'session.pause', paused: true },
    { type: 'party.sync', members: [{ ...who, sanity: 0, mythos: 99, playerName: 'Ana' }] },
    { type: 'investigator.upsert', ...who },
    { type: 'investigator.link', id: 3, ...who },
    { type: 'sanity.loss', externalId: 'a1', points: 5 },
    { type: 'sanity.gain', characterName: 'Harvey', points: 1 },
    { type: 'sanity.int_check', ...who, passed: false },
    { type: 'sanity.bout', ...who },
    { type: 'sanity.bout', ...who, kind: 'paranoia', rounds: 10 },
    { type: 'sanity.bout_end', ...who },
    { type: 'roll.push_start' },
    { type: 'roll.push_end', result: 'fail' },
    { type: 'roll.push_end', result: null },
    { type: 'mythos.level', level: 3 },
    { type: 'mythos.vacuum', active: true },
    { type: 'combat.start' },
    { type: 'combat.end' },
    { type: 'chase.start' },
    { type: 'chase.start', role: 'pursue', style: 'cosmic', distance: 5 },
    { type: 'chase.distance', delta: -1 },
    { type: 'chase.distance', delta: 1 },
    { type: 'chase.distance', distance: 1 },
    { type: 'chase.obstacle', result: 'failed' },
    { type: 'chase.obstacle', result: 'cleared', movesDistance: false },
    { type: 'chase.end', outcome: 'caught' },
    { type: 'chase.start', style: 'foot', auto: true },
    { type: 'chase.distance', distance: 1, auto: true },
    { type: 'chase.obstacle', result: 'failed', movesDistance: false, auto: true },
    { type: 'chase.end', outcome: 'escaped', auto: true },
    { type: 'scene.play', nameOrId: 'O porão' },
    { type: 'scene.play', nameOrId: 4 },
    { type: 'audio.stop_all' },
    { type: 'investigation.open', id: 3 },
    { type: 'party.import_strangers' },
    { type: 'party.sync', members: [{ ...who, dayLoss: 12, isTemporary: false, isIndefinite: true }] },
    { type: 'investigator.sync', ...who, sanity: 40, mythos: 3, dayLoss: 0, isTemporary: true, isIndefinite: false },
    { type: 'investigator.sync', externalId: 'a1' },
    { type: 'sanity.temporary_start', ...who },
    { type: 'sanity.indefinite_start', ...who },
    { type: 'scene.stop' },
    { type: 'scene.stop', id: 4 },
    { type: 'scene.sting' },
    { type: 'scene.sting', assetId: 9 },
    { type: 'playlist.toggle', id: 2 },
    { type: 'playlist.next' },
    { type: 'loop.toggle', id: 5 },
    { type: 'loop.volume', id: 5, volume: 0.35 },
    { type: 'effect.fire', id: 6 },
    { type: 'submix.dialogue' },
    { type: 'submix.dialogue', active: false },
    { type: 'submix.mute', channel: 'sfx' },
    { type: 'submix.mute', channel: 'ambience', muted: true },
    { type: 'submix.volume', channel: 'master', volume: 0 },
    { type: 'submix.volume', channel: 'music', volume: 1 },
    { type: 'whisper.cue', ...who, kind: 'bout' },
    { type: 'whisper.cue', ...who, kind: 'bout', bout: 'mania' },
    { type: 'whisper.cue', characterName: 'Harvey', kind: 'asset', assetId: 7 }
  ])('accepts $type, and drops what is not of the contract', (event) => {
    expect(parseVttEvent({ ...event, extra: 'x', __proto__: { polluted: true } })).toEqual(event)
  })

  it('leaves out the optional fields of a chase that came as null', () => {
    expect(parseVttEvent({ type: 'chase.start', role: null, style: null, distance: null })).toStrictEqual({ type: 'chase.start' })
    expect(parseVttEvent({ type: 'chase.distance', delta: null, distance: 2 })).toStrictEqual({ type: 'chase.distance', distance: 2 })
    expect(parseVttEvent({ type: 'chase.distance', delta: 1, distance: null })).toStrictEqual({ type: 'chase.distance', delta: 1 })
    expect(parseVttEvent({ type: 'chase.obstacle', result: 'failed', movesDistance: null })).toStrictEqual({ type: 'chase.obstacle', result: 'failed' })
  })

  it.each([
    null, [], 'sanity.loss', {}, { type: 'sanity.set' }, { type: 'toString' },
    { type: 'sanity.loss', points: 5 },
    { type: 'sanity.loss', externalId: '', points: 5 },
    { type: 'sanity.loss', externalId: 'x'.repeat(101), points: 5 },
    ...[0, -1, 100, 1.5, '5', NaN, undefined].map((points) => ({ type: 'sanity.loss', ...who, points })),
    { type: 'sanity.bout', ...who, kind: 'rage' },
    { type: 'sanity.bout', ...who, rounds: 11 },
    { type: 'sanity.int_check', ...who, passed: 'yes' },
    { type: 'party.sync', members: 'all' },
    { type: 'party.sync', members: Array.from({ length: 51 }, () => who) },
    { type: 'party.sync', members: [{ externalId: 'a1' }] },
    ...[{ sanity: 100 }, { sanity: '50' }, { mythos: -1 }, { mythos: 1.5 }, { playerName: '' }, { playerName: 'x'.repeat(201) }]
      .map((extra) => ({ type: 'party.sync', members: [{ ...who, ...extra }] })),
    { type: 'roll.push_end', result: 'maybe' },
    ...[0, 4, '2'].map((level) => ({ type: 'mythos.level', level })),
    { type: 'mythos.vacuum' },
    { type: 'chase.start', role: 'hide' },
    { type: 'chase.start', style: 'boat' },
    ...[0, 6, 1.5, '3'].flatMap((distance) => [{ type: 'chase.start', distance }, { type: 'chase.distance', distance }]),
    { type: 'chase.distance' },
    { type: 'chase.distance', delta: 1, distance: 3 },
    ...[0, 2, -2, 0.5, '1', true].map((delta) => ({ type: 'chase.distance', delta })),
    { type: 'chase.obstacle' },
    { type: 'chase.obstacle', result: 'escaped' },
    { type: 'chase.obstacle', result: 'failed', movesDistance: 1 },
    { type: 'chase.end' },
    { type: 'chase.end', outcome: 'won' },
    { type: 'chase.round' },
    { type: 'chase.end', outcome: 'caught', auto: 1 },
    { type: 'sanity.day_end' },
    ...[-1, 100, '5', undefined].map((mythos) => ({ type: 'sanity.mythos', ...who, mythos })),
    { type: 'investigator.status', ...who },
    { type: 'investigator.status', isDead: true },
    { type: 'session.pause', paused: 'yes' },
    ...['investigation.open', 'playlist.toggle', 'loop.toggle', 'effect.fire'].flatMap((type) => [0, -1, 1.5, '3', null, undefined].map((id) => ({ type, id }))),
    ...[{ dayLoss: -1 }, { dayLoss: 100 }, { isTemporary: 1 }, { isIndefinite: 'yes' }].flatMap((extra) => [
      { type: 'party.sync', members: [{ ...who, ...extra }] }, { type: 'investigator.sync', ...who, ...extra }
    ]),
    { type: 'investigator.sync', sanity: 40 },
    { type: 'sanity.temporary_start' },
    { type: 'scene.sting', assetId: 'x' },
    ...[-0.1, 1.1, '1', NaN, undefined].flatMap((volume) => [{ type: 'loop.volume', id: 5, volume }, { type: 'submix.volume', channel: 'sfx', volume }]),
    { type: 'submix.volume', channel: 'voice', volume: 1 },
    { type: 'submix.mute', channel: 'master' },
    { type: 'submix.mute', channel: 'sfx', muted: 'no' },
    { type: 'submix.dialogue', active: 1 },
    { type: 'whisper.cue', ...who },
    { type: 'whisper.cue', kind: 'bout' },
    { type: 'whisper.cue', ...who, kind: 'synth' },
    { type: 'whisper.cue', ...who, kind: 'bout', bout: 'rage' },
    { type: 'whisper.cue', ...who, kind: 'asset' },
    ...['', 0, -1, 1.5, null].map((nameOrId) => ({ type: 'scene.play', nameOrId }))
  ])('refuses %j', (event) => {
    expect(() => parseVttEvent(event)).toThrow(TypeError)
  })
})
