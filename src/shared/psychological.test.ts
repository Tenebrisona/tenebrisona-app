import { expect, it } from 'vitest'
import { APP_STINGER_IDS, APP_STINGERS } from './app-stingers'
import type { AppStinger } from './app-stingers'
import { BOUT_RHYTHMS, BOUT_SLOT_MOMENTS, boutWait, defaultBoutEffect, playsAt } from './psychological'
import { BOUT_KINDS } from './types/sanity.types'

const interval = { min_interval_s: 10, max_interval_s: 30 }

it('keeps every rhythm inside the interval, however long the bout is', () => {
  for (const rhythm of BOUT_RHYTHMS) {
    for (const elapsed of [-1, 0, 60, 120, 9000]) {
      for (const draw of [0, 0.5, 1]) {
        const wait = boutWait({ ...interval, rhythm }, elapsed, draw)
        expect(wait).toBeGreaterThanOrEqual(10)
        expect(wait).toBeLessThanOrEqual(30)
      }
    }
  }
})

it('speeds up, slows down or stays as it is', () => {
  const at = (rhythm: (typeof BOUT_RHYTHMS)[number]) => [0, 60, 120].map((elapsed) => boutWait({ ...interval, rhythm }, elapsed, 0.5))
  expect(at('steady')).toEqual([20, 20, 20])
  expect(at('rising')).toEqual([26, 20, 14])
  expect(at('fading')).toEqual([14, 20, 26])
})

it('gives each bout an opening, at least two sounds after it and a shape of its own', () => {
  for (const kind of BOUT_KINDS) {
    const moments = [BOUT_SLOT_MOMENTS[kind], ...APP_STINGER_IDS.filter((id) => APP_STINGERS[id].pool_id === kind).map((id) => (APP_STINGERS[id] as AppStinger).moment ?? 'any')]
    expect(moments.filter((moment) => playsAt(moment, 'opening')).length, kind).toBeGreaterThanOrEqual(1)
    expect(moments.filter((moment) => playsAt(moment, 'after')).length, kind).toBeGreaterThanOrEqual(2)
  }
  const shapes = BOUT_KINDS.map(defaultBoutEffect).map(({ first_wait_s, min_interval_s, max_interval_s, rhythm }) => [first_wait_s, min_interval_s, max_interval_s, rhythm].join())
  expect(new Set(shapes).size).toBe(BOUT_KINDS.length)
})
