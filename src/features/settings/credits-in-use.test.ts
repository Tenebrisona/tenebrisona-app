import { expect, it } from 'vitest'
import { needsAttribution } from '../../shared/sound-sources'
import { creditsInUse } from './credits-in-use'

const credit = (author: string, license = 'CC0') => ({ pack_name: 'Arkham', license, source_url: 'https://example.org', author })
const assets = [{ id: 1, credit: credit('Ana') }, { id: 2, credit: credit('Ana') }, { id: 3, credit: credit('Caio', 'CC BY 4.0') }, { id: 4, credit: null }]
const custom = (id: number) => ({ slot_id: 'mythos.level2_drone' as const, mode: 'custom' as const, custom_asset_id: id })

it('lists each author and license of a pack once', () => {
  expect(creditsInUse([1, 2, 3].map(custom), assets, ['mythos.level2_drone'], [])).toEqual({
    packs: [{ name: 'Arkham', authors: [{ author: 'Ana', license: 'CC0' }, { author: 'Caio', license: 'CC BY 4.0' }] }],
    recorded: [],
    hasUncredited: false,
    hasSynthetic: false
  })
})

it('credits only what is in use, and never a file without a credit', () => {
  const kept = { slot_id: 'mythos.level2_drone' as const, mode: 'synthetic' as const, custom_asset_id: 1 }
  expect(creditsInUse([kept], assets, [], [])).toEqual({ packs: [], recorded: [], hasUncredited: false, hasSynthetic: true })
  expect(creditsInUse([custom(4)], assets, [], [])).toEqual({ packs: [], recorded: [], hasUncredited: true, hasSynthetic: false })
})

it('credits what is in the recordings that play and in the stings of the app, each sound once', () => {
  const app = (slot_id: 'madness.scar_whisper' | 'madness.faint_collapse' | 'madness.mania_pulse') => ({ slot_id, mode: 'synthetic' as const, custom_asset_id: null })
  const { recorded, hasSynthetic } = creditsInUse(
    [app('madness.scar_whisper'), app('madness.faint_collapse'), app('madness.mania_pulse')], [], ['madness.scar_whisper', 'madness.faint_collapse'], ['paranoia_03', 'phobia_01']
  )
  expect(recorded.map(({ author }) => author)).toEqual(['Litruv', 'devilfish101', 'JakLocke', 'Mixkit'])
  expect(recorded.filter(needsAttribution).map(({ title, license, url }) => [title, license, url])).toEqual([
    ['Frantic violin screech', 'CC BY 4.0', 'https://freesound.org/s/237282/'],
    ['Body falling to floor 1', 'CC BY 4.0', 'https://freesound.org/s/261295/']
  ])
  expect(hasSynthetic).toBe(true)
})
