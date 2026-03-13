import { describe, expect, it } from 'vitest'
import type { Mind, MindPhase } from '../shared/types/sanity.types'
import { groupSanity, thresholdFromSanity } from './group-sanity'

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
