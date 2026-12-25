import { describe, expect, it } from 'vitest'
import { createMind } from './sanity-rules'
import type { Mind, MindPhase } from '../shared/types/sanity.types'
import { activeBouts, groupSanity, hasGroupScar, isInPlay, presentOnes, silentBouts, startedBouts, thresholdFromSanity, undecidedMinds, worstOff } from './group-sanity'

function mind(sanity: number, phase: MindPhase = { name: 'sane' }): Mind {
  return { sanity, mythos: 0, dayStart: sanity, dayLoss: 0, phase }
}

describe('thresholdFromSanity', () => {
  it.each([
    [99, 'normal'],
    [50, 'normal'],
    [49, 'stressed'],
    [20, 'stressed'],
    [19, 'broken'],
    [10, 'broken'],
    [9, 'abyss'],
    [0, 'abyss']
  ])('puts %i points in %s', (sanity, threshold) => {
    expect(thresholdFromSanity(sanity)).toBe(threshold)
  })
})

describe('worstOff', () => {
  const who = (id: number, sanity: number, status = 'alive', phase?: MindPhase) => ({ id, status, mind: mind(sanity, phase) })

  it('points at who is worst among those still in play', () => {
    const dead = who(1, 5, 'dead')
    const lost = who(2, 0, 'insane', { name: 'permanent' })
    expect([dead, lost, who(3, 40)].map(isInPlay)).toEqual([false, false, true])
    expect(worstOff([dead, lost, who(3, 40), who(4, 60), who(5, 40)])).toEqual([3, 5])
  })

  it('points at nobody when there is no difference', () => {
    expect(worstOff([])).toEqual([])
    expect(worstOff([who(1, 40)])).toEqual([])
    expect(worstOff([who(1, 40), who(2, 40)])).toEqual([])
  })
})

describe('groupSanity', () => {
  it('averages the table', () => {
    expect(groupSanity([mind(60), mind(30)], 'average')).toEqual({
      sanity: 45,
      threshold: 'stressed'
    })
  })

  it('takes the worst investigator', () => {
    expect(groupSanity([mind(60), mind(15), mind(30)], 'worst')).toEqual({
      sanity: 15,
      threshold: 'broken'
    })
  })

  it('takes the threshold from the rounded average', () => {
    expect(groupSanity([mind(50), mind(49)], 'average')).toEqual({
      sanity: 50,
      threshold: 'normal'
    })
    expect(groupSanity([mind(50), mind(49), mind(49)], 'average')).toEqual({
      sanity: 49,
      threshold: 'stressed'
    })
  })

  it.each(['average', 'worst'] as const)('leaves out the permanently insane (%s)', (mode) => {
    expect(groupSanity([mind(40), mind(0, { name: 'permanent' })], mode)).toEqual({
      sanity: 40,
      threshold: 'stressed'
    })
  })

  it('keeps investigators in other insane phases', () => {
    const latent = mind(5, { name: 'latent', insanity: { type: 'indefinite' } })

    expect(groupSanity([mind(60), latent], 'worst')).toEqual({ sanity: 5, threshold: 'abyss' })
  })

  it.each(['average', 'worst'] as const)('has no value for an empty table (%s)', (mode) => {
    expect(groupSanity([], mode)).toEqual({ sanity: null, threshold: 'normal' })
    expect(groupSanity([mind(0, { name: 'permanent' })], mode)).toEqual({
      sanity: null,
      threshold: 'normal'
    })
  })
})

it('lists who is in a bout now, without the dead', () => {
  const bout = { kind: 'paranoia', rounds: 3 } as const
  const inBout = mind(40, { name: 'bout', insanity: { type: 'indefinite' }, bout })
  const due = mind(40, { name: 'bout_due', insanity: { type: 'indefinite' } })
  expect(activeBouts([
    { id: 1, status: 'alive', mind: mind(60) }, { id: 2, status: 'insane', mind: inBout },
    { id: 3, status: 'dead', mind: inBout }, { id: 4, status: 'insane', mind: due }
  ])).toEqual(new Map([[2, bout]]))
})

describe('startedBouts', () => {
  const calm = mind(40)
  const inBout = mind(40, { name: 'bout', insanity: { type: 'indefinite' }, bout: { kind: 'paranoia', rounds: 3 } })
  const over = mind(40, { name: 'latent', insanity: { type: 'indefinite' } })
  const group = (mind: Mind, status = 'insane') => {
    const people = [{ id: 1, status, mind }]
    return { bouts: activeBouts(people), silentBouts: silentBouts(people) }
  }
  const started = (...steps: ReturnType<typeof group>[]) =>
    steps.slice(1).map((now, i) => [...startedBouts(steps[i], now).keys()])

  it('has a bout once, until it ends', () => {
    expect(started(group(calm), group(inBout), group(inBout), group(over), group(inBout))).toEqual([[1], [], [], [1]])
  })

  it('does not have it again when the dead come back', () => {
    expect(started(group(inBout), group(inBout, 'dead'), group(inBout))).toEqual([[], []])
    // Even when the mind was written again in the meantime
    expect(started(group(inBout), group(inBout, 'dead'), group(structuredClone(inBout)))).toEqual([[], []])
  })

  it('has the next one of who came back after the end', () => {
    expect(started(group(inBout), group(over, 'dead'), group(over), group(inBout))).toEqual([[], [], [1]])
  })
})

describe('hasGroupScar', () => {
  const scarred = mind(30, { name: 'latent', insanity: { type: 'indefinite' } })

  it('is there while one of the living has an indefinite insanity', () => {
    expect(hasGroupScar([{ status: 'alive', mind: mind(60) }, { status: 'insane', mind: scarred }])).toBe(true)
    expect(hasGroupScar([{ status: 'alive', mind: mind(60) }, { status: 'dead', mind: scarred }])).toBe(false)
    expect(hasGroupScar([{ status: 'insane', mind: mind(40, { name: 'latent', insanity: { type: 'temporary', hours: 2 } }) }])).toBe(false)
    expect(hasGroupScar([])).toBe(false)
  })
})

describe('undecidedMinds', () => {
  it('has the living who wait for the INT roll or for the bout', () => {
    const insanity = { type: 'indefinite' } as const
    const group = [
      { id: 1, status: 'alive', mind: mind(60, { name: 'int_check' }) },
      { id: 2, status: 'insane', mind: mind(40, { name: 'bout_due', insanity }) },
      { id: 3, status: 'dead', mind: mind(40, { name: 'bout_due', insanity }) },
      { id: 4, status: 'insane', mind: mind(40, { name: 'latent', insanity }) },
      { id: 5, status: 'alive', mind: mind(60) }
    ]
    expect([...undecidedMinds(group)]).toEqual([1, 2])
  })
})

it('hears nobody who is away, and goes on with the same bout when they come back', () => {
  const bout = { kind: 'mania', rounds: 5 } as const
  const lost = { ...createMind(30), phase: { name: 'bout', insanity: { type: 'indefinite' }, bout } } as Mind
  const group = (in_session: 0 | 1) => [{ id: 1, status: 'insane', mind: lost, in_session }, { id: 2, status: 'alive', mind: createMind(60), in_session: 1 as const }]
  const away = { bouts: activeBouts(group(0)), silentBouts: silentBouts(group(0)) }
  const back = { bouts: activeBouts(group(1)), silentBouts: silentBouts(group(1)) }
  expect(away).toEqual({ bouts: new Map(), silentBouts: new Set([1]) })
  expect(back).toEqual({ bouts: new Map([[1, bout]]), silentBouts: new Set() })
  expect(startedBouts(away, back).size).toBe(0)
  expect([hasGroupScar(group(0)), hasGroupScar(group(1))]).toEqual([false, true])
  expect(worstOff(group(0))).toEqual([])
  expect(presentOnes(group(0)).map(({ id }) => id)).toEqual([2])
  const undecided = [{ id: 1, status: 'alive', mind: { ...lost, phase: { name: 'int_check' } } as Mind, in_session: 0 as const }]
  expect(undecidedMinds(undecided).size).toBe(0)
})
