import { expect, it } from 'vitest'
import { creditsInUse } from './credits-in-use'

const credit = (author: string, license = 'CC0') => ({ pack_name: 'Arkham', license, source_url: 'https://example.org', author })
const assets = [{ id: 1, credit: credit('Ana') }, { id: 2, credit: credit('Ana') }, { id: 3, credit: credit('Caio', 'CC BY 4.0') }, { id: 4, credit: null }]
const custom = (id: number) => ({ mode: 'custom' as const, custom_asset_id: id })

it('lists each author and license of a pack once', () => {
  expect(creditsInUse([1, 2, 3].map(custom), assets)).toEqual({
    packs: [{ name: 'Arkham', authors: [{ author: 'Ana', license: 'CC0' }, { author: 'Caio', license: 'CC BY 4.0' }] }],
    hasUncredited: false,
    hasSynthetic: false
  })
})

it('credits only what is in use, and never a file without a credit', () => {
  const kept = { mode: 'synthetic' as const, custom_asset_id: 1 }
  expect(creditsInUse([kept], assets)).toEqual({ packs: [], hasUncredited: false, hasSynthetic: true })
  expect(creditsInUse([custom(4)], assets)).toEqual({ packs: [], hasUncredited: true, hasSynthetic: false })
})
