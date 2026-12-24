import { expect, it } from 'vitest'
import { creditsInUse } from './credits-in-use'

const credit = (author: string, license = 'CC0') => ({ pack_name: 'Arkham', license, source_url: 'https://example.org', author })
const assets = [{ id: 1, credit: credit('Ana') }, { id: 2, credit: credit('Ana') }, { id: 3, credit: credit('Caio', 'CC BY 4.0') }, { id: 4, credit: null }]
const custom = (id: number) => ({ slot_id: 'mythos.level2_drone' as const, mode: 'custom' as const, custom_asset_id: id })

it('lists each author and license of a pack once', () => {
  expect(creditsInUse([1, 2, 3].map(custom), assets, ['mythos.level2_drone'])).toEqual({
    packs: [{ name: 'Arkham', authors: [{ author: 'Ana', license: 'CC0' }, { author: 'Caio', license: 'CC BY 4.0' }] }],
    recorded: [],
    hasUncredited: false,
    hasSynthetic: false
  })
})

it('credits only what is in use, and never a file without a credit', () => {
  const kept = { slot_id: 'mythos.level2_drone' as const, mode: 'synthetic' as const, custom_asset_id: 1 }
  expect(creditsInUse([kept], assets, [])).toEqual({ packs: [], recorded: [], hasUncredited: false, hasSynthetic: true })
  expect(creditsInUse([custom(4)], assets, [])).toEqual({ packs: [], recorded: [], hasUncredited: true, hasSynthetic: false })
})

it('credits the recordings of the app that are in use', () => {
  const app = (slot_id: 'madness.scar_whisper' | 'madness.amnesia_void' | 'madness.mania_pulse') => ({ slot_id, mode: 'synthetic' as const, custom_asset_id: null })
  const { recorded, hasSynthetic } = creditsInUse([app('madness.scar_whisper'), app('madness.amnesia_void'), app('madness.mania_pulse')], [], ['madness.scar_whisper', 'madness.amnesia_void'])
  expect(recorded.map(({ author }) => author)).toEqual(['PappaBert', 'SoundReality', 'AudioPapkin'])
  expect(hasSynthetic).toBe(true)
})
