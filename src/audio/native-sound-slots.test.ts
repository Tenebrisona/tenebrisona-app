import { expect, it } from 'vitest'
import { NATIVE_SOUND_IDS } from '../shared/native-sounds'
import { NATIVE_SOUND_MODULES, NATIVE_SOUND_SLOTS } from './native-sound-slots'

const slot = (id: string) => NATIVE_SOUND_SLOTS.find((item) => item.id === id)!

it('describes every slot once, in a known module', () => {
  expect(NATIVE_SOUND_SLOTS.map(({ id }) => id)).toEqual(NATIVE_SOUND_IDS)
  expect(new Set(NATIVE_SOUND_SLOTS.map(({ name }) => name)).size).toBe(NATIVE_SOUND_IDS.length)
  for (const { module } of NATIVE_SOUND_SLOTS) expect(NATIVE_SOUND_MODULES).toContain(module)
})

it('has parameters with a default inside the range', () => {
  for (const { id, params } of NATIVE_SOUND_SLOTS) {
    expect(new Set(params.map((param) => param.id)).size, id).toBe(params.length)
    for (const { min, max, step, default: value } of params) {
      expect(min, id).toBeLessThan(max)
      expect(step, id).toBeGreaterThan(0)
      expect(value >= min && value <= max, id).toBe(true)
    }
  }
})

it('changes nothing of what is heard: level 1 is off, and the echo of each layer lasts 3 s', () => {
  expect(NATIVE_SOUND_SLOTS.filter(({ enabled }) => !enabled).map(({ id }) => id)).toEqual(['mythos.level1_bed'])
  for (const id of ['mythos.level1_bed', 'mythos.level2_drone', 'mythos.level3_heartbeat', 'mythos.level3_industrial']) {
    expect(slot(id).params.find((param) => param.id === 'echo_seconds')).toMatchObject({ min: 0.2, max: 90, default: 3, unit: 's' })
  }
  expect(slot('madness.scar_whisper').volume).toBe(0.01)
})
