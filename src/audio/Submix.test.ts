import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeLibrary } from './testing/fake-media'
import { FakeBufferSource, FakeExternalSource, levelBetween, pathsBetween } from './testing/fake-audio-context'
import type { FakeNode } from './testing/fake-audio-context'
import { FULL_VOLUMES, NOTHING_MUTED } from '../state/submix-rules'
import type { SubmixChannel, SubmixState } from '../state/submix-rules'
import { NEW_ASSET } from '../shared/testing/new-asset'
import type { Asset, AssetType, ContinuousScene } from '../shared/types/investigation.types'
import type { SceneLibrary } from './ContinuousScenePlayer'

let audio: LoadedAudio
let files: FakeLibrary
let submix: typeof import('./Submix').Submix
let player: typeof import('./AssetPlayer').AssetPlayer
let sounds: Map<number, Asset>

const state = (change: { volumes?: Partial<SubmixState['volumes']>; muted?: Partial<SubmixState['muted']>; dialogueMode?: boolean } = {}): SubmixState => ({
  volumes: { ...FULL_VOLUMES, ...change.volumes }, muted: { ...NOTHING_MUTED, ...change.muted }, dialogueMode: change.dialogueMode ?? false
})
const input = (channel: SubmixChannel) => submix.inputFor(channel) as unknown as FakeNode
const gain = (channel: SubmixChannel) => (input(channel) as unknown as { gain: { value: number } }).gain.value

/** Each sound has a duration of its own, which tells its source from the others. */
function asset(id: number, type: AssetType, changes: Partial<Asset> = {}): Asset {
  const duration = 20 + id
  files.files.set(id, { duration: type === 'sfx' || type === 'voice' ? 2 + id / 100 : duration })
  // A cut makes a loop play from memory
  const cut = type === 'music' || type === 'ambience' ? { start_ms: 0, end_ms: (duration - 1) * 1000 } : {}
  const made = { ...NEW_ASSET, id, type, title: `Som ${id}`, file_path: 'x', volume: 1, ...cut, ...changes }
  sounds.set(id, made)
  return made
}
/** How loud a sound arrives at the end of all the effects. Null when it does not play. */
function heard(id: number): number | null {
  const { type } = sounds.get(id)!
  const duration = type === 'sfx' || type === 'voice' ? 2 + id / 100 : 19 + id
  const source = [...audio.ctx.sources].find((node) => node instanceof FakeBufferSource && Math.abs(node.buffer!.duration - duration) < 0.001)
  return source ? Number(levelBetween(source, audio.bus.masterOutput).toFixed(4)) : null
}

beforeEach(async () => {
  audio = await loadAudio()
  files = new FakeLibrary(audio.ctx)
  sounds = new Map()
  submix = (await import('./Submix')).Submix
  player = (await import('./AssetPlayer')).AssetPlayer
  submix.apply(state())
})
afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

describe('the graph', () => {
  it('puts each channel before its bus, with only the cover of the soundtrack between the two', () => {
    expect(pathsBetween(input('sfx'), audio.bus.sfxBus)).toEqual([[input('sfx'), audio.bus.sfxBus]])
    const covers = (['music', 'ambience'] as const).map((channel) => {
      const ways = pathsBetween(input(channel), audio.bus.ambientBus)
      expect(ways).toHaveLength(1)
      expect(ways[0]).toHaveLength(3)
      return ways[0][1]
    })
    expect(covers[0]).toBe(covers[1])
    const bout = submix.boutInput as unknown as FakeNode
    expect(pathsBetween(bout, audio.bus.ambientBus)).toEqual([[bout, audio.bus.ambientBus]])
    expect(pathsBetween(input('sfx'), audio.bus.ambientBus)).toEqual([])
  })

  it('leaves the layers of the Mythos Meter out', async () => {
    const { mythosLayers } = await import('./MythosLayers')
    submix.apply(state({ muted: { sfx: true, music: true, ambience: true } }))
    audio.advance(1)
    expect(levelBetween(mythosLayers as unknown as FakeNode, audio.bus.sfxBus)).toBe(1)
  })
})

describe('the ramps', () => {
  it('takes the saved volumes at once when the app opens', async () => {
    unloadAudio()
    audio = await loadAudio()
    submix = (await import('./Submix')).Submix
    submix.apply(state({ volumes: { music: 0.3 } }))
    expect([gain('music'), gain('ambience'), gain('sfx')]).toEqual([0.3, 1, 1])
  })

  it.each([
    ['a slider', state(), state({ volumes: { music: 0.5 } }), 0.02],
    ['a mute', state(), state({ muted: { music: true } }), 0.25],
    ['the dialogue mode', state(), state({ dialogueMode: true }), 0.45],
    ['the end of the dialogue mode', state({ dialogueMode: true }), state(), 0.6]
  ])('moves with %s without a jump, in its own time', (_, before, now, seconds) => {
    submix.apply(before)
    audio.advance(1)
    const [from, to] = [gain('music'), before.dialogueMode ? 1 : now.muted.music ? 0 : now.dialogueMode ? 0.18 : 0.5]
    submix.apply(now)
    expect(gain('music')).toBeCloseTo(from)
    audio.advance(seconds / 2)
    expect(gain('music')).toBeCloseTo((from + to) / 2, 1)
    audio.advance(seconds / 2 + 0.001)
    expect(gain('music')).toBeCloseTo(to)
  })

  it('does not cut a fade short when a slider moves in the middle of it', () => {
    submix.apply(state({ dialogueMode: true }))
    audio.advance(0.2)
    const before = gain('music')
    submix.apply(state({ dialogueMode: true, volumes: { music: 0.9 } }))
    audio.advance(0.025)
    expect(before - gain('music')).toBeLessThan(0.12)
    audio.advance(0.3)
    expect(gain('music')).toBeCloseTo(0.9 * 0.18)
  })

  it('mutes in its own time also in the middle of a longer fade', () => {
    submix.apply(state({ dialogueMode: true }))
    audio.advance(1)
    submix.apply(state())
    audio.advance(0.05)
    submix.apply(state({ muted: { music: true } }))
    audio.advance(0.251)
    expect(gain('music')).toBe(0)
  })

  it('leaves the ramp of a channel alone when another one changes', () => {
    submix.apply(state({ muted: { ambience: true } }))
    audio.advance(0.1)
    submix.apply(state({ muted: { ambience: true }, volumes: { sfx: 0.2 } }))
    audio.advance(0.16)
    expect([gain('music'), gain('ambience')]).toEqual([1, 0])
    expect(gain('sfx')).toBeCloseTo(0.2)
  })
})

describe('what each channel holds', () => {
  const [SONG, RAIN, SHOT, LINE] = [1, 2, 3, 4]
  beforeEach(async () => {
    asset(SONG, 'music')
    asset(RAIN, 'ambience')
    asset(SHOT, 'sfx', { duck_ambient: 0 })
    asset(LINE, 'voice', { duck_ambient: 0 })
    await player.startLoop(sounds.get(SONG)!)
    await player.startLoop(sounds.get(RAIN)!)
    audio.advance(1)
    await player.fire(sounds.get(SHOT)!)
    await player.fire(sounds.get(LINE)!)
  })
  const all = () => [SONG, RAIN, SHOT, LINE].map(heard)

  it('mutes the music, the ambiences or the effects, one without the others', () => {
    expect(all()).toEqual([1, 1, 1, 1])
    for (const [channel, expected] of [['music', [0, 1, 1, 1]], ['ambience', [1, 0, 1, 1]], ['sfx', [1, 1, 0, 1]]] as const) {
      submix.apply(state({ muted: { [channel]: true } }))
      audio.advance(0.3)
      expect(all(), channel).toEqual(expected)
    }
  })

  it('lowers only the music in the dialogue mode, and gives it back', () => {
    submix.apply(state({ dialogueMode: true, volumes: { music: 0.5 } }))
    audio.advance(0.5)
    expect(all()).toEqual([0.09, 1, 1, 1])
    submix.apply(state({ volumes: { music: 0.5 } }))
    audio.advance(0.65)
    expect(all()).toEqual([0.5, 1, 1, 1])
  })

  it('does not lower a preview, which is heard as the file is', async () => {
    const { AssetPreview } = await import('./AssetPreview')
    submix.apply(state({ muted: { music: true } }))
    asset(9, 'music')
    await AssetPreview.play(sounds.get(9)!)
    audio.advance(0.3)
    expect(heard(9)).toBe(1)
    expect(heard(SONG)).toBe(0)
    AssetPreview.stop()
  })
})

describe('the tracks of a playlist', () => {
  it('are music, also an ambience, while an effect in it is still an effect', async () => {
    asset(1, 'ambience')
    asset(2, 'ambience')
    asset(3, 'sfx')
    await player.playTrack(sounds.get(1)!, () => {})
    await player.startLoop(sounds.get(2)!)
    await player.playTrack(sounds.get(3)!, () => {})
    audio.advance(1)
    submix.apply(state({ muted: { music: true } }))
    audio.advance(0.3)
    expect([1, 2, 3].map(heard)).toEqual([0, 1, 1])
  })

  it('goes back to its own channel when the Keeper turns the ambience on by hand', async () => {
    asset(1, 'ambience')
    await player.playTrack(sounds.get(1)!, () => {})
    audio.advance(1)
    submix.apply(state({ muted: { music: true } }))
    await player.startLoop(sounds.get(1)!)
    audio.advance(1)
    expect(heard(1)).toBe(1)
  })
})

describe('a continuous scene', () => {
  const [RAIN, WIND, STEM, OTHER_STEM, STING] = [1, 2, 10, 11, 20]
  let scenes: typeof import('./ContinuousScenePlayer').ContinuousScenePlayer
  const layers = (...ids: number[]) => ids.map((asset_id) => ({ asset_id, volume: 1, enabled: 1 as const, levels_mask: 7 }))
  const scene = (change: Partial<ContinuousScene>): ContinuousScene => ({
    id: 1, investigation_id: 1, name: 'Porão', notes: '', show_in_live: 1, position: 0, kind: 'continuous', music_mode: 'keep', playlist_id: null,
    music_asset_id: null, music_volume: 1, use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, spatial_stings: 0,
    mythos_level: null, ambience_layers: [], stings: [], sting_min_interval_s: 600, sting_max_interval_s: 600, crossfade_ms: 500, ...change
  })
  const library: SceneLibrary = { find: (id) => sounds.get(id), playlist: () => undefined, onError: (_, cause) => { throw cause } }

  beforeEach(async () => {
    scenes = (await import('./ContinuousScenePlayer')).ContinuousScenePlayer
    for (const id of [RAIN, WIND]) asset(id, 'ambience')
    for (const id of [STEM, OTHER_STEM]) asset(id, 'music')
    asset(STING, 'sfx', { duck_ambient: 0 })
    scenes.play(scene({ ambience_layers: layers(RAIN, WIND), use_music_stems: 1, music_stems: layers(STEM, OTHER_STEM), stings: layers(STING) }), library)
    await settle()
    audio.advance(2)
    expect(scenes.strikeNow()).toBe(STING)
    await settle()
  })
  /** The stems are read by a splicer of their own or from memory: what matters is that they come from the input. */
  const stemSources = () => audio.ctx.nodes.filter((node) => (node instanceof FakeBufferSource || node instanceof FakeExternalSource) &&
    pathsBetween(node, input('music')).length > 0)
  const stems = () => stemSources().map((node) => Number(levelBetween(node, audio.bus.masterOutput).toFixed(4)))

  it('loses its music and keeps its ambiences and its stings', () => {
    expect(stems()).toEqual([1, 1])
    submix.apply(state({ muted: { music: true } }))
    audio.advance(0.3)
    expect(stems()).toEqual([0, 0])
    expect([RAIN, WIND, STING].map(heard)).toEqual([1, 1, 1])
  })

  it('loses its ambiences and keeps its music', () => {
    submix.apply(state({ muted: { ambience: true } }))
    audio.advance(0.3)
    expect(stems()).toEqual([1, 1])
    expect([RAIN, WIND, STING].map(heard)).toEqual([0, 0, 1])
  })

  it('loses only its stings with the effects', () => {
    submix.apply(state({ muted: { sfx: true } }))
    audio.advance(0.3)
    expect(stems()).toEqual([1, 1])
    expect([RAIN, WIND, STING].map(heard)).toEqual([1, 1, 0])
  })
})

describe('the effects of the session, after the buses', () => {
  const beds = () => (['music', 'ambience'] as const).map((channel) => Number(levelBetween(input(channel), audio.bus.masterOutput).toFixed(4)))

  it('Sanity, a bout, the voice of the Keeper and the Vácuo still reach both the music and the ambiences', async () => {
    const { SanityDistortion } = await import('./SanityDistortion')
    const { BoutMix } = await import('./BoutMix')
    const { MythosScheduler } = await import('./MythosScheduler')
    await import('./VoiceDucking')
    // One way out of the ambientBus for the two: every effect is on it
    for (const channel of ['music', 'ambience'] as const) {
      const ways = pathsBetween(input(channel), audio.bus.masterOutput)
      expect(ways.length).toBeGreaterThan(0)
      for (const way of ways) expect(way[2]).toBe(audio.bus.ambientBus)
    }
    expect(audio.cutoff('ambientBus')).toBe(20_000)
    SanityDistortion.applyThreshold('abyss')
    audio.advance(5)
    expect(audio.cutoff('ambientBus')).toBeLessThan(20_000)

    BoutMix.hold('preview', 'paranoia', 0.1)
    audio.advance(1)
    const [music, ambience] = beds()
    expect(music).toBeLessThan(1)
    expect(ambience).toBe(music)
    BoutMix.release('preview', 0.1)
    audio.advance(1)

    submix.apply(state({ volumes: { music: 0.5 } }))
    MythosScheduler.apply({ level: 1, isVacuum: true })
    audio.advance(5)
    expect(beds()).toEqual([0, 0])
  })
})

describe('the ducking of an effect', () => {
  it('does not lower the music for an effect that is muted, and follows the mute in the middle of one', async () => {
    const shot = asset(1, 'sfx', { duck_ambient: 1 })
    files.files.set(1, { duration: 10 })
    submix.apply(state({ muted: { sfx: true } }))
    await player.fire(shot)
    audio.advance(0.5)
    expect(audio.level('ambientBus')).toBe(1)
    submix.apply(state())
    audio.advance(0.5)
    expect(audio.level('ambientBus')).toBeCloseTo(0.15)
    submix.apply(state({ muted: { sfx: true } }))
    audio.advance(1)
    expect(audio.level('ambientBus')).toBe(1)
  })

  it('still lowers it for a voice line while the effects are muted', async () => {
    submix.apply(state({ muted: { sfx: true } }))
    await player.fire(asset(1, 'voice', { duck_ambient: 1 }))
    audio.advance(0.5)
    expect(audio.level('ambientBus')).toBeCloseTo(0.15)
  })
})
