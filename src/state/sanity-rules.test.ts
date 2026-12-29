import { describe, expect, it } from 'vitest'
import type { Insanity, Mind, MindPhase, SanityEvent } from '../shared/types/sanity.types'
import { canGainSanity, canLoseSanity, createMind, hasSonicScar, maxSanity, needsDecision, sanityReducer } from './sanity-rules'

const temporary: Insanity = { type: 'temporary', hours: 4 }
const indefinite: Insanity = { type: 'indefinite' }
const bout = { kind: 'paranoia', rounds: 3 } as const

const sane: MindPhase = { name: 'sane' }
const intCheck: MindPhase = { name: 'int_check' }
const permanent: MindPhase = { name: 'permanent' }
const due = (insanity: Insanity): MindPhase => ({ name: 'bout_due', insanity })
const inBout = (insanity: Insanity): MindPhase => ({ name: 'bout', insanity, bout })
const latent = (insanity: Insanity): MindPhase => ({ name: 'latent', insanity })

function mind(overrides: Partial<Mind> = {}): Mind {
  return { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: sane, ...overrides }
}

/** Freezes the input, so any mutation throws. */
function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

const reduce = (state: Mind, event: SanityEvent) => sanityReducer(freeze(state), event)
const lose = (state: Mind, amount: number) => reduce(state, { type: 'sanity_lost', amount })

const everyPhase: MindPhase[] = [
  sane,
  intCheck,
  due(temporary),
  inBout(temporary),
  latent(temporary),
  due(indefinite),
  inBout(indefinite),
  latent(indefinite),
  permanent
]

describe('maxSanity', () => {
  it.each([
    [0, 99],
    [10, 89],
    [99, 0]
  ])('mythos %i gives %i', (mythos, max) => {
    expect(maxSanity(mythos)).toBe(max)
  })
})

describe('createMind', () => {
  it('starts sane with a fresh day', () => {
    expect(createMind(60)).toEqual(mind())
  })

  it.each([
    [120, 0, 99, 0],
    [80, 30, 69, 30],
    [50, -5, 50, 0],
    [50, 150, 0, 99],
    [50.9, 10.9, 50, 10],
    [NaN, NaN, 0, 0],
    [Infinity, 0, 99, 0]
  ])('clamps sanity %d and mythos %d', (sanity, mythos, expectedSanity, expectedMythos) => {
    const created = createMind(sanity, mythos)
    expect(created).toMatchObject({
      sanity: expectedSanity,
      mythos: expectedMythos,
      dayStart: expectedSanity,
      dayLoss: 0
    })
  })

  it('is permanently insane at 0', () => {
    expect(createMind(-3).phase).toEqual(permanent)
  })
})

describe('sanity_lost', () => {
  it('stays sane at 4 points', () => {
    expect(lose(mind(), 4)).toEqual(mind({ sanity: 56, dayLoss: 4 }))
  })

  it('asks for an INT roll at 5 points', () => {
    expect(lose(mind(), 5)).toEqual(mind({ sanity: 55, dayLoss: 5, phase: intCheck }))
  })

  it('does not add up separate losses under 5 for the INT roll', () => {
    expect(lose(lose(mind(), 4), 4).phase).toEqual(sane)
  })

  it('keeps int_check on further losses', () => {
    expect(lose(mind({ phase: intCheck }), 1).phase).toEqual(intCheck)
    expect(lose(mind({ phase: intCheck }), 5).phase).toEqual(intCheck)
  })

  it.each([
    [44, 8, 'int_check'],
    [44, 9, 'bout_due'],
    [60, 11, 'int_check'],
    [60, 12, 'bout_due']
  ])('from %i, losing %i leads to %s', (start, amount, phase) => {
    expect(lose(mind({ sanity: start, dayStart: start }), amount).phase.name).toBe(phase)
  })

  it('becomes indefinitely insane when small losses add up to a fifth', () => {
    const start = mind({ sanity: 40, dayStart: 40 })
    const first = lose(start, 4)
    expect(first.phase).toEqual(sane)
    expect(lose(first, 4)).toEqual(
      mind({ sanity: 32, dayStart: 40, dayLoss: 8, phase: due(indefinite) })
    )
  })

  it('reaches a fifth from int_check', () => {
    const state = mind({ sanity: 49, dayLoss: 11, phase: intCheck })
    expect(lose(state, 1).phase).toEqual(due(indefinite))
  })

  it.each([temporary, indefinite])('calls another bout on any loss while latent', (insanity) => {
    expect(lose(mind({ phase: latent(insanity) }), 1).phase).toEqual(due(insanity))
  })

  it('does not roll INT while latent', () => {
    expect(lose(mind({ phase: latent(temporary) }), 5).phase).toEqual(due(temporary))
  })

  it('escalates latent temporary insanity to indefinite', () => {
    expect(lose(mind({ phase: latent(temporary) }), 12).phase).toEqual(due(indefinite))
  })

  it('keeps latent indefinite insanity after a large loss', () => {
    expect(lose(mind({ phase: latent(indefinite) }), 20).phase).toEqual(due(indefinite))
  })

  it.each([sane, intCheck, latent(temporary), latent(indefinite)])(
    'is permanent at exactly 0',
    (phase) => {
      const state = mind({ sanity: 5, dayStart: 60, phase })
      expect(lose(state, 5)).toEqual(mind({ sanity: 0, dayLoss: 5, phase: permanent }))
    }
  )

  it('counts only the points actually lost', () => {
    expect(lose(mind({ sanity: 3 }), 10)).toMatchObject({ sanity: 0, dayLoss: 3 })
  })

  it.each([due(temporary), inBout(temporary), due(indefinite), inBout(indefinite), permanent])(
    'is ignored in %o',
    (phase) => {
      const state = mind({ phase })
      expect(lose(state, 10)).toBe(state)
    }
  )

  it.each([0, -1, 1.5, NaN, Infinity])('ignores amount %d', (amount) => {
    const state = mind()
    expect(lose(state, amount)).toBe(state)
  })
})

describe('sanity_gained', () => {
  const gain = (state: Mind, amount: number) => reduce(state, { type: 'sanity_gained', amount })

  it('keeps the day counters and the phase', () => {
    const state = mind({ sanity: 50, dayLoss: 10, phase: latent(temporary) })
    expect(gain(state, 5)).toEqual({ ...state, sanity: 55 })
  })

  it('caps at the maximum', () => {
    expect(gain(mind({ mythos: 35 }), 30).sanity).toBe(64)
  })

  it('returns the same object at the cap', () => {
    const state = mind({ sanity: 99 })
    expect(gain(state, 1)).toBe(state)
  })

  it('is ignored when permanent', () => {
    const state = mind({ sanity: 0, phase: permanent })
    expect(gain(state, 10)).toBe(state)
  })

  it.each([0, -1, 1.5, NaN, Infinity])('ignores amount %d', (amount) => {
    const state = mind()
    expect(gain(state, amount)).toBe(state)
  })
})

describe('sanity_corrected', () => {
  const correct = (state: Mind, sanity: number) =>
    reduce(state, { type: 'sanity_corrected', sanity })

  it('sets sanity and restarts the day without insanity', () => {
    expect(correct(mind({ dayLoss: 3 }), 20)).toEqual(mind({ sanity: 20, dayStart: 20 }))
  })

  it.each(everyPhase.slice(0, -1))('keeps %o', (phase) => {
    expect(correct(mind({ phase }), 30).phase).toEqual(phase)
  })

  it('clamps to the range', () => {
    expect(correct(mind({ mythos: 30 }), 90).sanity).toBe(69)
    expect(correct(mind(), -4)).toMatchObject({ sanity: 0, dayStart: 0, phase: permanent })
  })

  it('is permanent at 0', () => {
    expect(correct(mind({ phase: inBout(temporary) }), 0).phase).toEqual(permanent)
  })

  it('reverts permanent insanity', () => {
    const state = mind({ sanity: 0, dayLoss: 60, phase: permanent })
    expect(correct(state, 10)).toEqual(mind({ sanity: 10, dayStart: 10 }))
  })

  it('returns the same object when nothing changes', () => {
    const state = mind()
    expect(correct(state, 60)).toBe(state)
  })

  it.each([1.5, NaN, Infinity])('ignores %d', (value) => {
    const state = mind()
    expect(correct(state, value)).toBe(state)
  })
})

describe('bout_forced', () => {
  const event = { type: 'bout_forced', kind: 'flee', rounds: 3, hours: 5 } as const

  it('brings the bout and a temporary insanity, without a loss', () => {
    expect(sanityReducer(createMind(60), event)).toEqual({
      ...createMind(60), phase: { name: 'bout', insanity: { type: 'temporary', hours: 5 }, bout: { kind: 'flee', rounds: 3 } }
    })
  })

  it('is only for who is sane, with dice that exist', () => {
    const waiting = sanityReducer(createMind(60), { type: 'sanity_lost', amount: 5 })
    for (const mind of [waiting, createMind(0)]) expect(sanityReducer(mind, event)).toBe(mind)
    const sane = createMind(60)
    for (const wrong of [{ rounds: 0 }, { rounds: 11 }, { hours: 0 }, { hours: 1.5 }]) expect(sanityReducer(sane, { ...event, ...wrong })).toBe(sane)
  })
})

describe('mythos_changed', () => {
  const change = (state: Mind, mythos: number) => reduce(state, { type: 'mythos_changed', mythos })

  it('clamps sanity without counting a loss', () => {
    expect(change(mind(), 50)).toEqual(mind({ mythos: 50, sanity: 49 }))
  })

  it('keeps sanity below the maximum and the phase', () => {
    const state = mind({ phase: latent(temporary) })
    expect(change(state, 10)).toEqual({ ...state, mythos: 10 })
  })

  it('clamps out-of-range values', () => {
    expect(change(mind(), 150)).toMatchObject({ mythos: 99, sanity: 0, phase: permanent })
    expect(change(mind({ mythos: 10 }), -1).mythos).toBe(0)
  })

  it('returns the same object when nothing changes', () => {
    const state = mind()
    expect(change(state, 0)).toBe(state)
    expect(change(state, -5)).toBe(state)
  })

  it.each([1.5, NaN, Infinity])('ignores %d', (value) => {
    const state = mind()
    expect(change(state, value)).toBe(state)
  })
})

describe('INT roll', () => {
  it('passing remembers the horror', () => {
    const next = reduce(mind({ phase: intCheck }), { type: 'int_check_passed', hours: 7 })
    expect(next).toEqual(mind({ phase: due({ type: 'temporary', hours: 7 }) }))
  })

  it('failing represses the memory', () => {
    const next = reduce(mind({ phase: intCheck }), { type: 'int_check_failed' })
    expect(next).toEqual(mind())
  })

  it.each([0, 11, 2.5, NaN])('ignores %d hours', (hours) => {
    const state = mind({ phase: intCheck })
    expect(reduce(state, { type: 'int_check_passed', hours })).toBe(state)
  })

  it.each([1, 10])('accepts %i hours', (hours) => {
    const next = reduce(mind({ phase: intCheck }), { type: 'int_check_passed', hours })
    expect(next.phase.name).toBe('bout_due')
  })

  it.each(everyPhase.filter((phase) => phase.name !== 'int_check'))('is ignored in %o', (phase) => {
    const state = mind({ phase })
    expect(reduce(state, { type: 'int_check_passed', hours: 3 })).toBe(state)
    expect(reduce(state, { type: 'int_check_failed' })).toBe(state)
  })
})

describe('bout of madness', () => {
  const start: SanityEvent = { type: 'bout_started', kind: 'paranoia', rounds: 3 }

  it.each([due(temporary), latent(temporary), due(indefinite), latent(indefinite)])(
    'starts from %o',
    (phase) => {
      const insanity = 'insanity' in phase ? phase.insanity : undefined
      expect(reduce(mind({ phase }), start).phase).toEqual({ name: 'bout', insanity, bout })
    }
  )

  it.each([sane, intCheck, inBout(temporary), permanent])('does not start from %o', (phase) => {
    const state = mind({ phase })
    expect(reduce(state, start)).toBe(state)
  })

  it.each([0, 11, 1.5, NaN])('ignores %d rounds', (rounds) => {
    const state = mind({ phase: due(temporary) })
    expect(reduce(state, { type: 'bout_started', kind: 'faint', rounds })).toBe(state)
  })

  it.each([temporary, indefinite])('ends in latent insanity', (insanity) => {
    const next = reduce(mind({ phase: inBout(insanity) }), { type: 'bout_ended' })
    expect(next.phase).toEqual(latent(insanity))
  })

  it.each(everyPhase.filter((phase) => phase.name !== 'bout'))('cannot end in %o', (phase) => {
    const state = mind({ phase })
    expect(reduce(state, { type: 'bout_ended' })).toBe(state)
  })
})

describe('day_ended', () => {
  const end = (state: Mind) => reduce(state, { type: 'day_ended' })

  it('restarts the day count and keeps the phase', () => {
    const state = mind({ sanity: 50, dayLoss: 10, phase: latent(temporary) })
    expect(end(state)).toEqual({ ...state, dayStart: 50, dayLoss: 0 })
  })

  it('makes the fifth relative to the new start', () => {
    const next = lose(end(mind({ sanity: 44, dayLoss: 11 })), 9)
    expect(next.phase).toEqual(due(indefinite))
  })

  it('returns the same object on a fresh day', () => {
    const state = mind()
    expect(end(state)).toBe(state)
  })

  it('is ignored when permanent', () => {
    const state = mind({ sanity: 0, dayLoss: 60, phase: permanent })
    expect(end(state)).toBe(state)
  })
})

describe('temporary_insanity_ended', () => {
  const end = (state: Mind) => reduce(state, { type: 'temporary_insanity_ended' })

  it.each([due(temporary), inBout(temporary), latent(temporary)])('recovers from %o', (phase) => {
    const state = mind({ sanity: 50, dayLoss: 10, phase })
    expect(end(state)).toEqual({ ...state, phase: sane })
  })

  it.each([sane, intCheck, due(indefinite), inBout(indefinite), latent(indefinite), permanent])(
    'is ignored in %o',
    (phase) => {
      const state = mind({ phase })
      expect(end(state)).toBe(state)
    }
  )
})

describe('indefinite_insanity_cured', () => {
  const cure = (state: Mind) => reduce(state, { type: 'indefinite_insanity_cured' })

  it.each([due(indefinite), inBout(indefinite), latent(indefinite)])(
    'cures %o and restarts the day count',
    (phase) => {
      const next = cure(mind({ sanity: 40, dayLoss: 20, phase }))
      expect(next).toEqual(mind({ sanity: 40, dayStart: 40 }))
      expect(lose(next, 1).phase).toEqual(sane)
    }
  )

  it.each([sane, intCheck, due(temporary), inBout(temporary), latent(temporary), permanent])(
    'is ignored in %o',
    (phase) => {
      const state = mind({ phase })
      expect(cure(state)).toBe(state)
    }
  )
})

describe('what the sheet of a tabletop says', () => {
  it.each(everyPhase)('a temporary insanity without a bout, in %o', (phase) => {
    const state = mind({ phase })
    const next = reduce(state, { type: 'temporary_insanity_set', hours: 7 })
    if (phase.name === 'sane' || phase.name === 'int_check') expect(next.phase).toEqual({ name: 'latent', insanity: { type: 'temporary', hours: 7 } })
    else expect(next).toBe(state)
    expect(reduce(state, { type: 'temporary_insanity_set', hours: 11 })).toBe(state)
  })

  it.each(everyPhase)('an indefinite insanity, which keeps the bout, in %o', (phase) => {
    const state = mind({ phase })
    const next = reduce(state, { type: 'indefinite_insanity_set' })
    if (phase.name === 'permanent' || hasSonicScar(state)) return expect(next).toBe(state)
    expect(next.phase).toEqual('insanity' in phase ? { ...phase, insanity: indefinite } : latent(indefinite))
  })

  it('the losses of the day, with the start that makes the fifth right', () => {
    const next = reduce(mind({ sanity: 49, dayStart: 49 }), { type: 'day_loss_set', dayLoss: 11 })
    expect(next).toEqual(mind({ sanity: 49, dayStart: 60, dayLoss: 11 }))
    expect(lose(next, 1).phase).toEqual(due(indefinite))
    expect(reduce(next, { type: 'day_loss_set', dayLoss: 11 })).toBe(next)
    expect(reduce(next, { type: 'day_loss_set', dayLoss: 1.5 })).toBe(next)
    expect(reduce(mind({ sanity: 90 }), { type: 'day_loss_set', dayLoss: 30 }).dayStart).toBe(99)
    const lost = mind({ sanity: 0, phase: permanent })
    expect(reduce(lost, { type: 'day_loss_set', dayLoss: 5 })).toBe(lost)
  })
})

describe('selectors', () => {
  it.each(everyPhase)('canLoseSanity in %o', (phase) => {
    expect(canLoseSanity(mind({ phase }))).toBe(
      !['bout_due', 'bout', 'permanent'].includes(phase.name)
    )
  })

  it.each(everyPhase)('canGainSanity in %o, below the maximum', (phase) => {
    expect(canGainSanity(mind({ sanity: 89, mythos: 9, phase }))).toBe(phase.name !== 'permanent')
    expect(canGainSanity(mind({ sanity: 90, mythos: 9, phase }))).toBe(false)
  })

  it.each(everyPhase)('hasSonicScar in %o', (phase) => {
    expect(hasSonicScar(mind({ phase }))).toBe(
      'insanity' in phase && phase.insanity.type === 'indefinite'
    )
  })
})

it('waits for the Keeper only on the INT roll and before a bout', () => {
  const waits = (phase: MindPhase) => needsDecision({ ...createMind(40), phase })
  expect([intCheck, due(temporary), due(indefinite)].map(waits)).toEqual([true, true, true])
  const others: MindPhase[] = [sane, permanent, { name: 'bout', insanity: temporary, bout }, { name: 'latent', insanity: indefinite }]
  expect(others.map(waits)).toEqual([false, false, false, false])
})
