import { describe, expect, it } from 'vitest'
import { ACOUSTIC_PRESET_IDS, acousticPresetOf, applyAcousticPreset } from './acoustic-presets'
import { ASSET_SOUND_RANGES, DEFAULT_ASSET_SOUND } from '../shared/asset-sound'
import type { AssetSound } from '../shared/asset-sound'

const KEPT = { pan: -0.4, retrigger_mode: 'toggle', duck_ambient: 0 } as const
const sound: AssetSound = { ...DEFAULT_ASSET_SOUND, ...KEPT, pitch_semitones: 7, volume_jitter_db: 5 }

describe.each([{ isEffect: true }, { isEffect: false }])('%o', (options) => {
  it.each(ACOUSTIC_PRESET_IDS)('%s is known again, and keeps the choices of the Keeper', (id) => {
    const next = applyAcousticPreset(sound, id, options)
    expect(next).toMatchObject(KEPT)
    expect(acousticPresetOf(next, options)).toBe(id)
    // One replaces the other: nothing is left of the last
    const other = applyAcousticPreset(applyAcousticPreset(sound, 'rlyeh', options), id, options)
    expect(other).toEqual(next)
  })

  it.each(ACOUSTIC_PRESET_IDS)('%s can be saved', (id) => {
    const next = applyAcousticPreset(sound, id, options)
    for (const [key, { min, max }] of Object.entries(ASSET_SOUND_RANGES)) {
      const value = next[key as keyof typeof ASSET_SOUND_RANGES]
      expect(value, key).toBeGreaterThanOrEqual(min)
      expect(value, key).toBeLessThanOrEqual(max)
    }
  })
})

it('goes back to the sound of the file', () => {
  const draft = applyAcousticPreset(DEFAULT_ASSET_SOUND, 'crypt', { isEffect: true })
  expect(applyAcousticPreset(draft, 'original', { isEffect: true })).toEqual(DEFAULT_ASSET_SOUND)
})

it('is none of them once a control moves', () => {
  const draft = applyAcousticPreset(sound, 'door', { isEffect: true })
  expect(acousticPresetOf({ ...draft, filter_hz: 460 }, { isEffect: true })).toBeNull()
  expect(acousticPresetOf({ ...draft, pan: 1 }, { isEffect: true })).toBe('door')
})

it('leaves the jitter of a loop alone, where nobody would see it', () => {
  const loop = { ...sound, pan_jitter: 0.7 }
  expect(applyAcousticPreset(loop, 'rlyeh', { isEffect: false })).toMatchObject({ pan_jitter: 0.7, volume_jitter_db: 5 })
})
