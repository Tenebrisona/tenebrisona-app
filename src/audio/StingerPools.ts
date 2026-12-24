import type { FileProblem } from './NativeSounds'
import { defaultBoutEffect } from '../shared/psychological'
import type { BoutEffect, PsychologicalConfig } from '../shared/psychological'
import { BOUT_KINDS } from '../shared/types/sanity.types'
import type { BoutKind } from '../shared/types/sanity.types'
import type { Asset } from '../shared/types/investigation.types'

/** StingerPools — the files that the Keeper gave to each bout and to each loss, and what a bout does to the music. */
class StingerPoolsClass {
  private static instance: StingerPoolsClass
  private config: PsychologicalConfig = { bouts: BOUT_KINDS.map(defaultBoutEffect), stingers: [] }
  private assets: ReadonlyMap<number, Asset> = new Map()
  private problems: ReadonlyMap<number, FileProblem> = new Map()
  private readonly problemListeners = new Set<() => void>()

  private constructor() {}

  static getInstance(): StingerPoolsClass {
    if (!StingerPoolsClass.instance) {
      StingerPoolsClass.instance = new StingerPoolsClass()
    }
    return StingerPoolsClass.instance
  }

  /** Takes the configuration in use and the library where its files are. */
  configure(config: PsychologicalConfig, assets: readonly Asset[]): void {
    this.config = config
    this.assets = new Map(assets.map((asset) => [asset.id, asset]))
    this.problems = new Map(config.stingers.flatMap(({ id, asset_id }) =>
      this.assets.get(asset_id)?.missing_flag === 1 ? [[id, 'missing'] as const] : []))
    this.problemListeners.forEach((listener) => listener())
  }

  effectOf(kind: BoutKind): BoutEffect {
    return this.config.bouts.find((bout) => bout.kind === kind) ?? defaultBoutEffect(kind)
  }

  /** By the id of the stinger. */
  getProblems = (): ReadonlyMap<number, FileProblem> => this.problems

  subscribeProblems = (listener: () => void): (() => void) => {
    this.problemListeners.add(listener)
    return () => this.problemListeners.delete(listener)
  }
}

export const StingerPools = StingerPoolsClass.getInstance()
