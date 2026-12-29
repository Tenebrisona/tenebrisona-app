import { STING_INTERVAL_S } from '../shared/types/investigation.types'
import type { MythosLevel } from '../shared/types/audio.types'
import type { AssetType, ContinuousScene, SceneLayer, SceneMusicMode } from '../shared/types/investigation.types'

export const MYTHOS_LEVELS: readonly MythosLevel[] = [1, 2, 3]

const bitOf = (level: MythosLevel) => 1 << (level - 1)

export function hasMythosLevel(mask: number, level: MythosLevel): boolean {
  return (mask & bitOf(level)) !== 0
}

/** Takes the level in or out. The last one stays: a sound without any level would never be heard. */
export function toggleMythosLevel(mask: number, level: MythosLevel): number {
  return (mask ^ bitOf(level)) || mask
}

type TypeOf = (assetId: number) => AssetType | undefined

/** What is on, has a sound of one of these types by now and, with a level, is heard there. */
function active(layers: readonly SceneLayer[], typeOf: TypeOf, types: readonly AssetType[], level?: MythosLevel): SceneLayer[] {
  return layers.filter(({ asset_id, enabled, levels_mask }) => {
    const type = typeOf(asset_id)
    return enabled === 1 && type !== undefined && types.includes(type) && (level === undefined || hasMythosLevel(levels_mask, level))
  })
}

/** The layers that are on, and whose sound still loops as an ambience. Without a level, the ones of any. */
export const activeLayers = (layers: readonly SceneLayer[], typeOf: TypeOf, level?: MythosLevel) => active(layers, typeOf, ['ambience'], level)

/** The stings that are on, and whose sound still plays once. */
export const activeStings = (stings: readonly SceneLayer[], typeOf: TypeOf, level?: MythosLevel) => active(stings, typeOf, ['sfx', 'voice'], level)

/** The layers of the music that are on. All of them play, and only the ones of the level are heard. */
export const activeStems = (stems: readonly SceneLayer[], typeOf: TypeOf, level?: MythosLevel) => active(stems, typeOf, ['music'], level)

/** Over the volume of the sound. */
export function stemGain({ volume, levels_mask }: SceneLayer, level: MythosLevel, musicVolume: number): number {
  return hasMythosLevel(levels_mask, level) ? volume * musicVolume : 0
}

/** Where the music of a scene comes from. */
export function musicSourceOf({ use_music_stems, music_mode }: Pick<ContinuousScene, 'use_music_stems' | 'music_mode'>): SceneMusicMode | 'stems' {
  return use_music_stems === 1 ? 'stems' : music_mode
}

/** As long as the echo of the Mythos Meter, unless the scene itself changes faster. */
export const levelFadeSeconds = ({ crossfade_ms }: Pick<ContinuousScene, 'crossfade_ms'>) => Math.min(3, crossfade_ms / 1000)

const STING_PACE: Record<MythosLevel, number> = { 1: 1, 2: 0.65, 3: 0.4 }

/** The wait between two stings at a level. */
export function stingWait(
  { sting_min_interval_s, sting_max_interval_s, sting_mythos_scale }: Pick<ContinuousScene, 'sting_min_interval_s' | 'sting_max_interval_s' | 'sting_mythos_scale'>,
  level: MythosLevel
): Pick<StingPool, 'minSeconds' | 'maxSeconds'> {
  const pace = sting_mythos_scale === 1 ? STING_PACE[level] : 1
  const scale = (seconds: number) => Math.max(STING_INTERVAL_S.min, seconds * pace)
  return { minSeconds: scale(sting_min_interval_s), maxSeconds: scale(sting_max_interval_s) }
}

/** What the Keeper changed in the scene that is on. It ends with the scene, which stays as it was saved. */
export interface LiveMix {
  /** By sound. The ones that are not here are as the scene has them. */
  layers: Readonly<Record<number, LayerMix>>
  /** From 0 to 1: how loud the layers and the stings are, and how often the stings come. */
  intensity: number
  /** None is drawn. One that the Keeper asks for still strikes. */
  areStingsPaused: boolean
}

export interface LayerMix {
  volume: number
  isOn: boolean
}

/** Here the scene is as it was prepared. */
export const PREPARED_INTENSITY = 0.5
export const PREPARED_MIX: LiveMix = { layers: {}, intensity: PREPARED_INTENSITY, areStingsPaused: false }

export const layerMix = ({ asset_id, volume, enabled }: SceneLayer, { layers }: LiveMix): LayerMix =>
  layers[asset_id] ?? { volume, isOn: enabled === 1 }

/** The layers go from a quarter of their volume to 1.6 times it. */
const intensityGain = (intensity: number) => (intensity < PREPARED_INTENSITY ? 4 : 1.6) ** (2 * intensity - 1)
/** The waits go from 2.5 times as long to 0.4. */
const intensityWait = (intensity: number) => 2.5 ** (1 - 2 * intensity)

/** The scene as it is heard now. */
export function mixScene(scene: ContinuousScene, mix: LiveMix): ContinuousScene {
  const gain = intensityGain(mix.intensity)
  const wait = intensityWait(mix.intensity)
  const louder = (volume: number) => Math.min(1, volume * gain)
  return {
    ...scene,
    ambience_layers: scene.ambience_layers.map((layer) => {
      const { volume, isOn } = layerMix(layer, mix)
      return { ...layer, volume: louder(volume), enabled: isOn ? 1 : 0 }
    }),
    // One that is muted goes on in silence, to come back in step with the others
    music_stems: scene.music_stems.map((stem) => {
      const { volume, isOn } = layerMix(stem, mix)
      return { ...stem, volume: isOn || stem.enabled === 0 ? louder(volume) : 0, enabled: isOn ? 1 : stem.enabled }
    }),
    stings: scene.stings.map((sting) => ({ ...sting, volume: louder(sting.volume) })),
    sting_min_interval_s: scene.sting_min_interval_s * wait,
    sting_max_interval_s: scene.sting_max_interval_s * wait
  }
}

/** What the button of the mix has to tell while its panel is closed. */
export function mixSignal(scene: ContinuousScene, mix: LiveMix): 'prepared' | 'changed' | 'paused' {
  if (mix.areStingsPaused) return 'paused'
  const isChanged = [...scene.ambience_layers, ...scene.music_stems].some((layer) => {
    const { volume, isOn } = layerMix(layer, mix)
    return volume !== layer.volume || isOn !== (layer.enabled === 1)
  })
  return isChanged || mix.intensity !== PREPARED_INTENSITY ? 'changed' : 'prepared'
}

export interface LayerChange {
  /** Only in the scene before. */
  leaving: number[]
  /** In both: the loop goes on, and only its volume changes. */
  staying: SceneLayer[]
  entering: SceneLayer[]
}

/** What changes in the ambiences from one scene to another. */
export function changeLayers(before: readonly number[], after: readonly SceneLayer[]): LayerChange {
  return {
    leaving: before.filter((id) => !after.some(({ asset_id }) => asset_id === id)),
    staying: after.filter(({ asset_id }) => before.includes(asset_id)),
    entering: after.filter(({ asset_id }) => !before.includes(asset_id))
  }
}

export interface StingBag {
  /** What is still to play before it is shuffled again, next first. */
  rest: readonly number[]
  last: number | null
}

export const NEW_BAG: StingBag = { rest: [], last: null }

/** Shuffled, each one once, and never the same twice in a row when there are two or more. Null when there is none. */
export function drawSting(bag: StingBag, ids: readonly number[], random: () => number): { id: number; bag: StingBag } | null {
  let rest = bag.rest.filter((id) => ids.includes(id))
  if (rest.length === 0) {
    rest = [...ids]
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[rest[i], rest[j]] = [rest[j], rest[i]]
    }
  }
  // The last one may come first in a new round, or right after a strike that the Keeper chose
  const index = rest.findIndex((id) => id !== bag.last)
  const id = index < 0 && ids.length > 1 ? ids.find((other) => other !== bag.last)! : rest[Math.max(index, 0)]
  if (id === undefined) return null
  return { id, bag: { rest: rest.filter((other) => other !== id), last: id } }
}

export interface StingPool {
  ids: readonly number[]
  minSeconds: number
  maxSeconds: number
}

interface StingSchedulerOptions {
  /** From 0 to 1, for the order and for the waits. */
  random: () => number
  strike: (assetId: number) => void
}

/** Strikes one of the pool after each drawn wait, until it stops. While it is held, nothing strikes. */
export function createStingScheduler({ random, strike }: StingSchedulerOptions) {
  let pool: StingPool | null = null
  let bag = NEW_BAG
  let isHeld = false
  /** Nothing is drawn, but what is asked for strikes. */
  let isPaused = false
  let timer: ReturnType<typeof setTimeout> | undefined
  /** The wait under way: when it began, and where it was drawn between both ends. Null while there is none. */
  let waiting: { since: number; draw: number } | null = null

  const schedule = () => {
    clearTimeout(timer)
    if (!pool || pool.ids.length === 0 || isHeld || isPaused) {
      waiting = null
      return
    }
    waiting ??= { since: Date.now(), draw: random() }
    const { minSeconds, maxSeconds } = pool
    const due = waiting.since + (minSeconds + waiting.draw * (maxSeconds - minSeconds)) * 1000
    timer = setTimeout(() => strikeNow(), Math.max(0, due - Date.now()))
  }

  const wait = () => {
    waiting = null
    schedule()
  }

  /** The next one, or the one that was asked for. Null when nothing can strike now. The wait starts over. */
  const strikeNow = (assetId?: number): number | null => {
    if (!pool || isHeld || (assetId !== undefined && !pool.ids.includes(assetId))) return null
    const drawn = assetId === undefined
      ? drawSting(bag, pool.ids, random)
      : { id: assetId, bag: { rest: bag.rest.filter((id) => id !== assetId), last: assetId } }
    wait()
    if (!drawn) return null
    bag = drawn.bag
    strike(drawn.id)
    return drawn.id
  }

  return {
    /** In place of the pool before, and without its pause. */
    start: (next: StingPool) => {
      pool = next
      isPaused = false
      wait()
    },
    /**
     * The same scene with other stings or another pace. The wait goes on, longer or shorter, and what was
     * already played still counts. One that would be over by now ends after a moment, and not on the change.
     */
    change: (next: StingPool) => {
      pool = next
      if (waiting) {
        const { minSeconds, maxSeconds } = next
        const total = (minSeconds + waiting.draw * (maxSeconds - minSeconds)) * 1000
        waiting.since = Math.max(waiting.since, Date.now() + STING_INTERVAL_S.min * 1000 - total)
      }
      schedule()
    },
    /** After the silence there is a whole wait, so that nothing strikes right at its end. */
    hold: (isHolding: boolean) => {
      if (isHolding === isHeld) return
      isHeld = isHolding
      wait()
    },
    /** As with the silence, there is a whole wait after it. */
    pause: (isPausing: boolean) => {
      if (isPausing === isPaused) return
      isPaused = isPausing
      wait()
    },
    strikeNow,
    stop: () => {
      pool = null
      isPaused = false
      bag = NEW_BAG
      wait()
    }
  }
}
