import type { AssetType, SceneLayer } from '../shared/types/investigation.types'

/** The layers that are on, and whose sound still loops as an ambience. */
export function activeLayers(layers: readonly SceneLayer[], typeOf: (assetId: number) => AssetType | undefined): SceneLayer[] {
  return layers.filter(({ asset_id, enabled }) => enabled === 1 && typeOf(asset_id) === 'ambience')
}

/** The stings that are on, and whose sound still plays once. */
export function activeStings(stings: readonly SceneLayer[], typeOf: (assetId: number) => AssetType | undefined): SceneLayer[] {
  return stings.filter(({ asset_id, enabled }) => {
    const type = typeOf(asset_id)
    return enabled === 1 && (type === 'sfx' || type === 'voice')
  })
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
  let timer: ReturnType<typeof setTimeout> | undefined

  const wait = () => {
    clearTimeout(timer)
    if (!pool || pool.ids.length === 0 || isHeld) return
    const { minSeconds, maxSeconds } = pool
    timer = setTimeout(() => strikeNow(), (minSeconds + random() * (maxSeconds - minSeconds)) * 1000)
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
    /** In place of the pool before. */
    start: (next: StingPool) => {
      pool = next
      wait()
    },
    /** After the silence there is a whole wait, so that nothing strikes right at its end. */
    hold: (isHolding: boolean) => {
      if (isHolding === isHeld) return
      isHeld = isHolding
      wait()
    },
    strikeNow,
    stop: () => {
      pool = null
      bag = NEW_BAG
      clearTimeout(timer)
    }
  }
}
