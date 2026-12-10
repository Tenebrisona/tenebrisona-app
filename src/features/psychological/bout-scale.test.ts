import { afterEach, expect, it } from 'vitest'
import { setLocale } from '../../shared/i18n'
import { defaultBoutEffect } from '../../shared/psychological'
import { hzToMuffle, isDefaultBout, moveInterval, MUFFLE_STEPS, muffleText, muffleToHz } from './bout-scale'

afterEach(() => setLocale('pt-BR'))

it('goes from open to the most muffled by ratios, and every step can be reached and kept', () => {
  expect([muffleToHz(0), muffleToHz(MUFFLE_STEPS)]).toEqual([20_000, 100])
  expect(muffleToHz(100)).toBe(1414)
  const steps = Array.from({ length: MUFFLE_STEPS + 1 }, (_, i) => i)
  expect(steps.map((step) => hzToMuffle(muffleToHz(step)))).toEqual(steps)
})

it('says what is cut in the unit that is easier to read', () => {
  expect([20_000, 12_400, 2500, 500].map(muffleText)).toEqual(['nada cortado', 'corta acima de 12 kHz', 'corta acima de 2,5 kHz', 'corta acima de 500 Hz'])
  setLocale('en-US')
  expect(muffleText(2500)).toBe('cuts above 2.5 kHz')
})

it('never crosses the two ends of the interval', () => {
  const interval = { min_interval_s: 12, max_interval_s: 30 }
  expect(moveInterval(interval, 'min_interval_s', 20)).toEqual({ min_interval_s: 20, max_interval_s: 30 })
  expect(moveInterval(interval, 'min_interval_s', 45)).toEqual({ min_interval_s: 30, max_interval_s: 30 })
  expect(moveInterval(interval, 'max_interval_s', 5)).toEqual({ min_interval_s: 12, max_interval_s: 12 })
})

it('tells a bout that was changed', () => {
  expect(isDefaultBout(defaultBoutEffect('mania'))).toBe(true)
  expect(isDefaultBout({ ...defaultBoutEffect('mania'), max_interval_s: 31 })).toBe(false)
  expect(isDefaultBout({ ...defaultBoutEffect('mania'), spatial_path: 'off' })).toBe(false)
})
