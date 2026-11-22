import { describe, expect, it } from 'vitest'
import { parseVttEvent } from './vtt-event.js'

const who = { externalId: 'a1', characterName: 'Harvey' }

describe('parseVttEvent', () => {
  it.each([
    { type: 'party.sync', members: [who] },
    { type: 'party.sync', members: [{ ...who, sanity: 0, mythos: 99, playerName: 'Ana' }] },
    { type: 'investigator.upsert', ...who },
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
    { type: 'scene.play', nameOrId: 'O porão' },
    { type: 'scene.play', nameOrId: 4 },
    { type: 'audio.stop_all' }
  ])('accepts $type, and drops what is not of the contract', (event) => {
    expect(parseVttEvent({ ...event, extra: 'x', __proto__: { polluted: true } })).toEqual(event)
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
    ...['', 0, -1, 1.5, null].map((nameOrId) => ({ type: 'scene.play', nameOrId }))
  ])('refuses %j', (event) => {
    expect(() => parseVttEvent(event)).toThrow(TypeError)
  })
})
