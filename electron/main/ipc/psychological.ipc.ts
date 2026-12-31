import { ipcMain } from 'electron'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { PsychologicalRepo } from '../../services/db/repositories/psychological.repo.js'
import { MAX_NATIVE_VOLUME } from '../../../src/shared/native-sounds.js'
import { BOUT_EFFECT_RANGES, BOUT_RHYTHMS, BOUT_SPATIAL_PATHS, MAX_STINGERS_PER_POOL, MAX_TRACKS_PER_BOUT, STING_MOMENTS, STINGER_POOL_IDS } from '../../../src/shared/psychological.js'
import type { BoutEffectUpdate, BoutTrackUpdate, StingerPoolId, StingerUpdate } from '../../../src/shared/psychological.js'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types.js'
import { asBoolean, asId, asNumber, asOneOf, asRecord } from './validate.js'

const asPool = (value: unknown): StingerPoolId => asOneOf(value, 'pool_id', STINGER_POOL_IDS)

function asEffectNumber(data: Record<string, unknown>, id: keyof typeof BOUT_EFFECT_RANGES): number {
  const { min, max } = BOUT_EFFECT_RANGES[id]
  return asNumber(data[id], id, min, max)
}

export function parseBoutEffectUpdate(value: unknown): BoutEffectUpdate {
  const data = asRecord(value, 'bout effect')
  const update: BoutEffectUpdate = {}
  for (const id of ['level', 'cutoff_hz', 'distortion', 'first_wait_s'] as const) {
    if (data[id] !== undefined) update[id] = asEffectNumber(data, id)
  }
  if (data.spatial_path !== undefined) update.spatial_path = asOneOf(data.spatial_path, 'spatial_path', BOUT_SPATIAL_PATHS)
  if (data.rhythm !== undefined) update.rhythm = asOneOf(data.rhythm, 'rhythm', BOUT_RHYTHMS)
  if (data.min_interval_s === undefined && data.max_interval_s === undefined) return update
  const min_interval_s = asEffectNumber(data, 'min_interval_s')
  const max_interval_s = asEffectNumber(data, 'max_interval_s')
  if (min_interval_s > max_interval_s) throw new TypeError('max_interval_s must not be below min_interval_s')
  return { ...update, min_interval_s, max_interval_s }
}

export function parseStingerUpdate(value: unknown): StingerUpdate {
  const data = asRecord(value, 'stinger')
  const update: StingerUpdate = {}
  if (data.enabled !== undefined) update.enabled = asBoolean(data.enabled, 'enabled')
  if (data.volume !== undefined) update.volume = asNumber(data.volume, 'volume', 0, MAX_NATIVE_VOLUME)
  if (data.moment !== undefined) update.moment = asOneOf(data.moment, 'moment', STING_MOMENTS)
  return update
}

function parseTrackUpdate(value: unknown): BoutTrackUpdate {
  const data = asRecord(value, 'track')
  const update: BoutTrackUpdate = {}
  if (data.enabled !== undefined) update.enabled = asBoolean(data.enabled, 'enabled')
  if (data.volume !== undefined) update.volume = asNumber(data.volume, 'volume', 0, MAX_NATIVE_VOLUME)
  return update
}

export function registerPsychologicalHandlers(): void {
  ipcMain.handle('psychological:getAll', () => PsychologicalRepo.getAll())

  ipcMain.handle('psychological:updateBout', (_event, kind: unknown, data: unknown) =>
    PsychologicalRepo.updateBout(asOneOf(kind, 'kind', BOUT_KINDS), parseBoutEffectUpdate(data)))

  ipcMain.handle('psychological:reset', (_event, poolId: unknown) => {
    if (poolId === 'all') PsychologicalRepo.resetAll()
    else PsychologicalRepo.reset(asPool(poolId))
    return PsychologicalRepo.getAll()
  })

  ipcMain.handle('psychological:addStinger', (_event, poolId: unknown, assetId: unknown) => {
    const pool = asPool(poolId)
    const asset = asId(assetId, 'asset_id')
    if (!AssetRepo.getById(asset)) throw new Error(`asset ${asset} not found`)
    const existing = PsychologicalRepo.findStinger(pool, asset)
    if (existing) return existing
    if (PsychologicalRepo.countStingers(pool) >= MAX_STINGERS_PER_POOL) throw new Error(`a pool has up to ${MAX_STINGERS_PER_POOL} stingers`)
    return PsychologicalRepo.addStinger(pool, asset)
  })

  ipcMain.handle('psychological:updateStinger', (_event, id: unknown, data: unknown) =>
    PsychologicalRepo.updateStinger(asId(id), parseStingerUpdate(data)))

  ipcMain.handle('psychological:removeStinger', (_event, id: unknown) => PsychologicalRepo.removeStinger(asId(id)))

  ipcMain.handle('psychological:addTrack', (_event, kind: unknown, assetId: unknown) => {
    const bout = asOneOf(kind, 'kind', BOUT_KINDS)
    const id = asId(assetId, 'asset_id')
    if (!AssetRepo.getById(id)) throw new Error(`asset ${id} not found`)
    const existing = PsychologicalRepo.findTrack(bout, id)
    if (existing) return existing
    if (PsychologicalRepo.countTracks(bout) >= MAX_TRACKS_PER_BOUT) throw new Error(`a bout has up to ${MAX_TRACKS_PER_BOUT} tracks`)
    return PsychologicalRepo.addTrack(bout, id)
  })

  ipcMain.handle('psychological:updateTrack', (_event, id: unknown, data: unknown) =>
    PsychologicalRepo.updateTrack(asId(id), parseTrackUpdate(data)))

  ipcMain.handle('psychological:removeTrack', (_event, id: unknown) => PsychologicalRepo.removeTrack(asId(id)))
}
