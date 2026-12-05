import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadAudio, unloadAudio } from '../testing/load-audio'
import type { LoadedAudio } from '../testing/load-audio'
import { playCaughtImpact, playEscapeRelief, playManeuverSurge, playObstacleCrash, startChasePulse, startChasePursuer } from './chase'
import { CHASE_STYLES } from '../../shared/types/chase.types'

let audio: LoadedAudio
beforeEach(async () => {
  audio = await loadAudio()
})
afterEach(unloadAudio)

const heard = () => audio.playingOn('madnessBus').length
const bus = () => audio.AudioEngine.bus.madnessBus

describe.each(CHASE_STYLES)('a chase in %s', (style) => {
  it('has loops that change their pace, do not pile up, and leave nothing', () => {
    const { ctx } = audio.AudioEngine
    const loops = [startChasePulse(ctx, bus(), { style, pace: 0, farBpm: 108, nearBpm: 172 }), startChasePursuer(ctx, bus(), { style, pace: 0 })]
    audio.advance(3)
    loops.forEach((loop) => loop.setPace(1, 1))
    audio.advance(5)
    const soon = heard()
    expect(soon).toBeGreaterThan(0)
    audio.advance(30)
    expect(heard()).toBeLessThan(soon * 2.5)
    loops.forEach((loop) => loop.stop(0.2))
    audio.advance(0.3)
    expect(heard()).toBe(0)
  })

  it('has blows that end by themselves and tell it once', () => {
    const { ctx } = audio.AudioEngine
    let ends = 0
    const onEnded = () => ends++
    playObstacleCrash(ctx, bus(), { style, onEnded })
    playManeuverSurge(ctx, bus(), { style, onEnded })
    audio.advance(4)
    expect(heard()).toBe(0)
    expect(ends).toBe(2)
  })
})

it('ends the two outcomes of a chase once each', () => {
  const { ctx } = audio.AudioEngine
  let ends = 0
  const onEnded = () => ends++
  playEscapeRelief(ctx, bus(), { onEnded, seconds: 3 })
  playCaughtImpact(ctx, bus(), { onEnded })
  audio.advance(8)
  expect(heard()).toBe(0)
  expect(ends).toBe(2)
})
