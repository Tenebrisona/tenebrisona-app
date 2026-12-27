import { expect, it } from 'vitest'
import { boutSpatialPath, defaultBoutEffect } from '../../../src/shared/psychological'
import { editor as editorEn } from '../../../src/shared/i18n/en-US/editor'
import { sounds as soundsEn } from '../../../src/shared/i18n/en-US/sounds'
import { editor as editorPt } from '../../../src/shared/i18n/pt-BR/editor'
import { sounds as soundsPt } from '../../../src/shared/i18n/pt-BR/sounds'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types'
import { thresholdFromSanity } from '../../../src/state/group-sanity'
import { buildMania, buildPhobia, draw, MANIAS, PHOBIAS, THEMES } from './afflictions.mjs'
import { buildRoll, canPush, outcomeOf, rollDie, thresholds } from './dice.mjs'
import { ACOUSTICS, BOUTS, buildBout, buildSanity, explainLoss, PATHS, tierOf } from './madness.mjs'

it.each([
  [1, 50, 'critical'], [1, 1, 'critical'], [2, 50, 'extreme'], [10, 50, 'extreme'], [11, 50, 'hard'], [25, 50, 'hard'], [26, 50, 'regular'], [50, 50, 'regular'], [51, 50, 'failure'],
  // Half and a fifth are rounded down
  [11, 55, 'extreme'], [12, 55, 'hard'], [27, 55, 'hard'], [28, 55, 'regular'], [2, 9, 'hard'],
  // The fumble changes at 50
  [95, 49, 'failure'], [96, 49, 'fumble'], [100, 49, 'fumble'], [96, 50, 'failure'], [99, 50, 'failure'], [100, 50, 'fumble'], [99, 99, 'regular'], [100, 99, 'fumble']
])('a roll of %i with a skill of %i is a %s', (roll, skill, outcome) => expect(outcomeOf(roll, skill)).toBe(outcome))

it('refuses numbers that are not of a roll', () => {
  for (const [roll, skill] of [[0, 50], [101, 50], [50, 0], [50, 100], [1.5, 50], [NaN, 50]]) expect(() => outcomeOf(roll, skill)).toThrow(RangeError)
  expect(thresholds(57)).toEqual({ regular: 57, hard: 28, extreme: 11 })
  expect([rollDie(100, () => 0), rollDie(100, () => 0.99999)]).toEqual([1, 100])
})

it('offers to push only a failure, and never a fumble', () => {
  expect(['critical', 'extreme', 'hard', 'regular', 'failure', 'fumble'].filter(canPush)).toEqual(['failure'])
  const [failure, fumble] = [80, 100].map((roll) => buildRoll('en-US', { roll, skill: 40, name: '**@everyone**', userId: '7' }))
  expect(failure.components[0].components[0].custom_id).toBe('roll_push:7:40:80')
  expect(failure.embeds[0].title).not.toContain('**@everyone')
  expect(fumble.components).toEqual([])
})

it('says about each bout what the app does with it', () => {
  expect(BOUTS.map(({ kind }: { kind: string }) => kind)).toEqual(BOUT_KINDS)
  for (const { kind, music, path } of BOUTS) {
    const { level, cutoff_hz, distortion } = defaultBoutEffect(kind)
    expect({ kind, music, path }).toEqual({ kind, music: { level, muffled: cutoff_hz < 20_000, distorted: distortion > 0 }, path: boutSpatialPath(kind, 'auto') })
  }
  expect(buildBout('pt-BR', { number: 4, rounds: 1 }).embeds[0].fields[0].value).toBe('1 rodada (1D10)')
})

it('uses the names that the app uses', () => {
  for (const [id, { en, pt }] of Object.entries(PATHS) as [string, { en: string; pt: string }][]) {
    const key = `spatial_${id}` as keyof typeof soundsPt
    expect([en, pt]).toEqual([soundsEn[key], soundsPt[key]])
  }
  for (const [id, { en, pt }] of Object.entries(ACOUSTICS) as [string, { en: string; pt: string }][]) {
    const key = `shaping.${id}` as keyof typeof editorPt
    expect([en, pt]).toEqual([editorEn[key], editorPt[key]])
  }
})

it('has the limits of the sound of the app', () => {
  for (let points = 0; points <= 99; points++) expect(tierOf(points).id, String(points)).toBe(thresholdFromSanity(points))
})

it('explains a loss by the rules of the app', () => {
  expect(explainLoss(60, 4)).toEqual({ left: 56, result: 'none' })
  expect(explainLoss(60, 5)).toEqual({ left: 55, result: 'int_check' })
  expect(explainLoss(60, 12)).toEqual({ left: 48, result: 'indefinite' })
  // With 44, a fifth is 8.8: 9 points
  expect([8, 9].map((loss) => explainLoss(44, loss).result)).toEqual(['int_check', 'indefinite'])
  expect(explainLoss(3, 99)).toEqual({ left: 0, result: 'permanent' })
  expect(buildSanity('en-US', 44).embeds[0].fields[0].value).toContain('**9** in one day')
  expect(buildSanity('en-US', 0).embeds[0].fields).toEqual([])
})

it('has a phobia and a mania for every draw, in both languages', () => {
  for (const items of [PHOBIAS, MANIAS]) {
    expect(new Set(items.map((item: { name: { en: string } }) => item.name.en)).size).toBe(items.length)
    for (const { name, about, theme } of items) {
      expect([name.en, name.pt, about.en, about.pt].every(Boolean)).toBe(true)
      expect(THEMES).toHaveProperty(theme)
    }
    expect([draw(items, () => 0), draw(items, () => 0.99999)]).toEqual([items[0], items.at(-1)])
  }
  expect(buildPhobia('pt-BR', PHOBIAS[0], 37).embeds[0].fields[1].value).toContain('Tabela IX')
  expect(buildMania('en-US', MANIAS[0], 37).embeds[0].fields[1].value).toContain('Table X')
})
