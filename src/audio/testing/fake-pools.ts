import type { FakeLibrary } from './fake-media'
import { FakeBufferSource } from './fake-audio-context'
import type { FakeSource } from './fake-audio-context'
import { settle } from './load-audio'
import { defaultBoutEffect } from '../../shared/psychological'
import type { BoutEffect, BoutTrack, Stinger, StingerPoolId } from '../../shared/psychological'
import { NEW_ASSET } from '../../shared/testing/new-asset'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { BoutKind } from '../../shared/types/sanity.types'
import type { Asset } from '../../shared/types/investigation.types'

/** The psychological pools of a test. Every file has a length of its own, which tells which one plays. */
export class FakePools {
  bouts: BoutEffect[] = BOUT_KINDS.map(defaultBoutEffect)
  stingers: Stinger[] = []
  music: BoutTrack[] = []
  assets: Asset[] = []
  private readonly library: FakeLibrary
  private readonly pools: typeof import('../StingerPools').StingerPools

  constructor(library: FakeLibrary, pools: typeof import('../StingerPools').StingerPools) {
    this.library = library
    this.pools = pools
  }

  async send(): Promise<void> {
    this.pools.configure({ bouts: this.bouts, stingers: this.stingers, music: this.music }, this.assets)
    // One file at a time, each with many steps
    for (let i = 0; i < 1 + this.stingers.length; i++) await settle()
  }

  /** The stinger and its file have the same id. Call `send` after the last one. */
  add(pool_id: StingerPoolId, id: number, seconds: number, { asset = {}, ...stinger }: Partial<Stinger> & { asset?: Partial<Asset> } = {}): void {
    this.library.files.set(id, { duration: seconds })
    this.assets = [...this.assets, { ...NEW_ASSET, id, title: `File ${id}`, type: 'sfx', file_path: `${id}.wav`, ...asset }]
    this.stingers = [...this.stingers, { id, pool_id, asset_id: id, enabled: true, volume: 1, moment: 'any', ...stinger }]
  }

  /** A cut makes it play from memory. The track and its file have the same id. */
  addMusic(kind: BoutKind, id: number, seconds: number, { asset = {}, ...track }: Partial<BoutTrack> & { asset?: Partial<Asset> } = {}): void {
    this.library.files.set(id, { duration: seconds + 1 })
    this.assets = [...this.assets, { ...NEW_ASSET, id, title: `Music ${id}`, type: 'music', file_path: `${id}.wav`, start_ms: 0, end_ms: seconds * 1000, volume: 1, ...asset }]
    this.music = [...this.music, { id, kind, asset_id: id, enabled: true, volume: 1, ...track }]
  }

  async change(id: number, change: Partial<Stinger>): Promise<void> {
    this.stingers = this.stingers.map((stinger) => (stinger.id === id ? { ...stinger, ...change } : stinger))
    await this.send()
  }

  async setBout(kind: BoutKind, change: Partial<BoutEffect>): Promise<void> {
    this.bouts = this.bouts.map((bout) => (bout.kind === kind ? { ...bout, ...change } : bout))
    await this.send()
  }
}

/** The sources that play a file, and not the 3 s of noise of the synthesizers. */
export const filesAmong = (sources: FakeSource[]): FakeBufferSource[] =>
  sources.filter((source): source is FakeBufferSource => source instanceof FakeBufferSource && source.buffer?.duration !== 3)
