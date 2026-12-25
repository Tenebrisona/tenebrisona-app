import { describe, expect, it } from 'vitest'
import { DEFAULT_ASSET_METADATA } from '../../shared/asset-metadata'
import { DEFAULT_ASSET_SOUND } from '../../shared/asset-sound'
import type { Asset } from '../../shared/types/investigation.types'
import { buildUpdate, cardOf, changedCard, clampIntro, introRange, keptIntro } from './card-draft'
import type { AssetDraft } from './card-draft'

const asset = {
  ...DEFAULT_ASSET_METADATA, ...DEFAULT_ASSET_SOUND, id: 1, title: 'Chuva', type: 'ambience', volume: 1, start_ms: 0, end_ms: null,
  bpm: null, key: null, tags: ['Clima'], duration_ms: null, measured_lufs: null, peak_db: null
} as unknown as Asset

const draft = (change: Partial<AssetDraft> = {}): AssetDraft => ({
  card: cardOf(asset), trim: { start_ms: 0, end_ms: null }, sound: DEFAULT_ASSET_SOUND, type: 'ambience', tags: ['Clima'],
  bpm: null, key: null, intro: null, levelled: null, ...change
})

describe('changedCard', () => {
  it('has only what changed', () => {
    expect(changedCard(cardOf(asset), { ...cardOf(asset), favorite: 1, era: '1920s' })).toEqual({ favorite: 1, era: '1920s' })
  })

  it('trims the texts and saves an empty one as null', () => {
    expect(changedCard(cardOf(asset), { ...cardOf(asset), artist: '  ', title: ' Chuva ', keeper_notes: ' ' })).toEqual({})
    expect(changedCard(cardOf(asset), { ...cardOf(asset), artist: ' Ana ' })).toEqual({ artist: 'Ana' })
    expect(changedCard({ ...cardOf(asset), album: 'X' }, { ...cardOf(asset), album: '' })).toEqual({ album: null })
  })
})

describe('the introduction', () => {
  it('is dropped when the cut leaves it out', () => {
    expect(keptIntro({ start_ms: 0, end_ms: 5000 }, 4900)).toBe(4900)
    expect(keptIntro({ start_ms: 0, end_ms: 5000 }, 4901)).toBeNull()
    expect(keptIntro({ start_ms: 2000, end_ms: null }, 2000)).toBeNull()
    expect(keptIntro({ start_ms: 0, end_ms: null }, null)).toBeNull()
  })

  it('stays inside the cut when it is moved', () => {
    const cut = { start: 1000, end: 5000 }
    expect(introRange(cut)).toEqual({ min: 1001, max: 4900 })
    expect(clampIntro(cut, 0)).toBe(1001)
    expect(clampIntro(cut, 9000)).toBe(4900)
    expect(clampIntro(cut, 2000.4)).toBe(2000)
    expect(clampIntro({ start: 0, end: 100 }, 50)).toBeNull()
  })
})

describe('buildUpdate', () => {
  it('is empty when nothing changed', () => {
    expect(buildUpdate(asset, draft())).toEqual({})
  })

  it('has only what changed, with the two cut points together', () => {
    const update = buildUpdate(asset, draft({
      trim: { start_ms: 100, end_ms: null }, tags: [], intro: 3000, card: { ...cardOf(asset), title: 'Garoa' }
    }))
    expect(update).toEqual({ start_ms: 100, end_ms: null, tags: [], intro_end_ms: 3000, title: 'Garoa' })
  })

  it('sends the measures with a levelled volume', () => {
    const measures = { duration_ms: 9000, measured_lufs: -12, peak_db: -1 }
    expect(buildUpdate(asset, draft({ levelled: { volume: 0.5, measures } }))).toEqual({ volume: 0.5, ...measures })
    expect(buildUpdate(asset, draft({ levelled: { volume: 1, measures } }))).toEqual(measures)
  })
})
