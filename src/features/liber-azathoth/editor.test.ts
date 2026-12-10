import { describe, expect, it } from 'vitest'
import { DEFAULT_ASSET_SOUND } from '../../shared/asset-sound'
import { NEW_ASSET } from '../../shared/testing/new-asset'
import { formatTime } from '../../shared/format-time'
import { addTags, changedSound, hzToSlider, isOriginalSound, moveHandle, parseBpm, parseTime, scaleBpm, sliderToHz, soundOf, toCut, toTrim } from './editor'

describe('formatTime', () => {
  it('writes minutes, and hours only when needed', () => {
    expect(formatTime(1500)).toBe('0:01,500')
    expect(formatTime(3_723_004)).toBe('1:02:03,004')
  })

  it('can drop trailing zeros', () => {
    expect(formatTime(1500, { compact: true })).toBe('0:01,5')
    expect(formatTime(4000, { compact: true })).toBe('0:04,0')
  })
})

describe('parseTime', () => {
  it.each([
    ['0:01,5', 1500],
    ['1:02.25', 62_250],
    ['90', 90_000],
    [' 2.005 ', 2005],
    ['1:02:03', 3_723_000]
  ])('reads %s', (text, ms) => {
    expect(parseTime(text)).toBe(ms)
  })

  it.each(['', 'abc', '-1', '1:60', '1:60:00', '1,2345', '1::2'])('rejects "%s"', (text) => {
    expect(parseTime(text)).toBeNull()
  })
})

describe('cut', () => {
  it('clamps a stored cut to the file', () => {
    expect(toCut({ start_ms: 1000, end_ms: 9000 }, 5000)).toEqual({ start: 1000, end: 5000 })
    expect(toCut({ start_ms: 8000, end_ms: null }, 5000)).toEqual({ start: 0, end: 5000 })
  })

  it('stores the end of the file as null', () => {
    expect(toTrim({ start: 0, end: 5000 }, 5000)).toEqual({ start_ms: 0, end_ms: null })
  })

  it('keeps the handles from crossing', () => {
    const cut = { start: 1000, end: 2000 }
    expect(moveHandle(cut, 'start', 3000, 5000)).toEqual({ start: 1900, end: 2000 })
    expect(moveHandle(cut, 'end', 0, 5000)).toEqual({ start: 1000, end: 1100 })
  })
})

describe('addTags', () => {
  it('splits on commas, skips repeats and keeps the known spelling', () => {
    expect(addTags(['Porta'], 'porta, tiros,', ['Tiros'])).toEqual({ tags: ['Porta', 'Tiros'] })
  })

  it('refuses long tags and too many tags', () => {
    expect(addTags([], 'a'.repeat(31), [])).toHaveProperty('error')
    expect(addTags(Array.from({ length: 12 }, (_, i) => `t${i}`), 'mais', [])).toHaveProperty('error')
  })
})

describe('parseBpm', () => {
  it('reads a tempo, with a comma or a point, and an empty text as none', () => {
    expect([' 90 ', '92,5', '92.5', '20', '300', ''].map(parseBpm)).toEqual([90, 92.5, 92.5, 20, 300, null])
  })

  it('refuses anything else', () => {
    for (const text of ['19', '301', 'rápido', '-90', '9e1', '90,', '1.000']) expect(parseBpm(text)).toBeUndefined()
  })
})

describe('scaleBpm', () => {
  it('halves and doubles, with a comma and at most two decimals', () => {
    expect(scaleBpm('140', 0.5)).toBe('70')
    expect(scaleBpm('82.5', 2)).toBe('165')
    expect(scaleBpm('92,55', 0.5)).toBe('46,28')
  })

  it('stops at the edges of the valid range', () => {
    expect([scaleBpm('40', 0.5), scaleBpm('39,9', 0.5)]).toEqual(['20', null])
    expect([scaleBpm('150', 2), scaleBpm('150,1', 2)]).toEqual(['300', null])
  })

  it('has nothing to scale without a valid tempo', () => {
    expect(['', 'rápido', '400'].map((text) => scaleBpm(text, 0.5))).toEqual([null, null, null])
  })
})

describe('sound', () => {
  it('saves only what changed', () => {
    const saved = soundOf({ ...NEW_ASSET, pan: 0.5 })
    expect(saved).toEqual({ ...DEFAULT_ASSET_SOUND, pan: 0.5 })
    expect(changedSound(saved, { ...saved, pan: 0, fade_in_ms: 200 })).toEqual({ pan: 0, fade_in_ms: 200 })
    expect(changedSound(saved, { ...saved })).toEqual({})
    expect([isOriginalSound(saved), isOriginalSound(DEFAULT_ASSET_SOUND)]).toEqual([false, true])
  })

  it('goes through the frequencies in equal ratios, and no step gets stuck', () => {
    expect([0, 50, 100].map(sliderToHz)).toEqual([80, 1130, 16_000])
    for (let step = 0; step <= 100; step++) expect(Math.round(hzToSlider(sliderToHz(step)))).toBe(step)
  })
})

it('counts a movement as a change, and not the settings of one that is off', () => {
  expect(isOriginalSound({ ...DEFAULT_ASSET_SOUND, spatial_path: 'orbit' })).toBe(false)
  expect(isOriginalSound({ ...DEFAULT_ASSET_SOUND, spatial_depth: 0.2, spatial_speed: 2 })).toBe(true)
})
