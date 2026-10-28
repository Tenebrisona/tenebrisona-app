import { ipcMain } from 'electron'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { NativeSoundRepo } from '../../services/db/repositories/native-sound.repo.js'
import { listNativeRecordings } from '../../services/native-recordings.js'
import { MAX_NATIVE_VOLUME, NATIVE_SOUND_IDS, NATIVE_SOUND_MODES, NATIVE_SOUND_RULES } from '../../../src/shared/native-sounds.js'
import type { NativeSoundId, NativeSoundUpdate } from '../../../src/shared/native-sounds.js'
import { asBoolean, asId, asNumber, asOneOf, asRecord } from './validate.js'

const asSlot = (value: unknown): NativeSoundId => asOneOf(value, 'slot_id', NATIVE_SOUND_IDS)

function asParams(slotId: NativeSoundId, value: unknown): Record<string, number> {
  const { params } = NATIVE_SOUND_RULES[slotId]
  return Object.fromEntries(Object.entries(asRecord(value, 'dsp_params')).map(([id, number]) => {
    const param = params.find((item) => item.id === id)
    if (!param) throw new TypeError(`${slotId} has no parameter ${id.slice(0, 50)}`)
    return [id, asNumber(number, id, param.min, param.max)]
  }))
}

export function parseNativeSoundUpdate(slotId: NativeSoundId, value: unknown): NativeSoundUpdate {
  const data = asRecord(value, 'native sound')
  const update: NativeSoundUpdate = {}
  if (data.mode !== undefined) update.mode = asOneOf(data.mode, 'mode', NATIVE_SOUND_MODES)
  if (data.custom_asset_id !== undefined) {
    update.custom_asset_id = data.custom_asset_id === null ? null : asId(data.custom_asset_id, 'custom_asset_id')
  }
  if (data.volume !== undefined) update.volume = asNumber(data.volume, 'volume', 0, MAX_NATIVE_VOLUME)
  if (data.enabled !== undefined) update.enabled = asBoolean(data.enabled, 'enabled')
  if (data.dsp_params !== undefined) update.dsp_params = asParams(slotId, data.dsp_params)
  return update
}

function updateSlot(slotId: NativeSoundId, update: NativeSoundUpdate) {
  const { custom_asset_id = NativeSoundRepo.get(slotId).custom_asset_id } = update
  if (update.mode === 'custom' && custom_asset_id === null) throw new TypeError('mode custom needs a custom_asset_id')
  if (update.custom_asset_id && !AssetRepo.getById(update.custom_asset_id)) {
    throw new Error(`asset ${update.custom_asset_id} not found`)
  }
  // Without its sound, the slot goes back to the synthesizer
  return NativeSoundRepo.update(slotId, custom_asset_id === null ? { ...update, mode: 'synthetic' } : update)
}

export function registerNativeSoundHandlers(): void {
  ipcMain.handle('nativeSound:getAll', () => NativeSoundRepo.getAll())

  ipcMain.handle('nativeSound:getRecordings', () => listNativeRecordings())

  ipcMain.handle('nativeSound:update', (_event, slotId: unknown, data: unknown) => {
    const slot = asSlot(slotId)
    return updateSlot(slot, parseNativeSoundUpdate(slot, data))
  })

  ipcMain.handle('nativeSound:reset', (_event, slotId: unknown) => {
    if (slotId === 'all') NativeSoundRepo.resetAll()
    else NativeSoundRepo.reset(Array.isArray(slotId) ? slotId.map(asSlot) : [asSlot(slotId)])
    return NativeSoundRepo.getAll()
  })
}
