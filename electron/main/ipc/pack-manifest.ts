import { EntryError, MAX_NATIVE_VOLUME, NATIVE_SOUND_IDS, NATIVE_SOUND_MODES, readCredit, readPackFile, readPackName } from '../../../src/shared/native-sounds.js'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate, PackList, PackProblem } from '../../../src/shared/native-sounds.js'
import { ASSET_SOUND_RANGES } from '../../../src/shared/asset-sound.js'
import type { AssetSound } from '../../../src/shared/asset-sound.js'
import { MAX_STINGERS_PER_POOL, STING_MOMENTS, STINGER_POOL_IDS } from '../../../src/shared/psychological.js'
import type { BoutEffect, BoutEffectUpdate, Stinger, StingerPoolId, StingMoment } from '../../../src/shared/psychological.js'
import { ASSET_TYPES } from '../../../src/shared/types/investigation.types.js'
import type { Asset, AssetCredit, AssetType } from '../../../src/shared/types/investigation.types.js'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types.js'
import type { BoutKind } from '../../../src/shared/types/sanity.types.js'
import type { AssetUpdate } from '../../../src/shared/types/ipc.js'
import type { CustomVoiceData } from '../../../src/shared/voice-presets.js'
import { t } from '../../../src/shared/i18n/index.js'
import { parseAssetUpdate } from './library.ipc.js'
import { parseNativeSoundUpdate } from './native-sound.ipc.js'
import { parseBoutEffectUpdate } from './psychological.ipc.js'
import { asBoolean, asNumber, asOneOf, asRecord, asText } from './validate.js'
import { parseNewVoice } from './voice-preset.ipc.js'

/** How a sound is cut and played. The rest of what the library knows about it is of the Keeper, and stays out of the pack. */
export const PACK_SOUND_FIELDS = [
  'volume', 'start_ms', 'end_ms', ...(Object.keys(ASSET_SOUND_RANGES) as (keyof typeof ASSET_SOUND_RANGES)[]),
  'filter_type', 'retrigger_mode', 'duck_ambient', 'spatial_path'
] as const satisfies (keyof AssetSound | 'volume' | 'start_ms' | 'end_ms')[]

/** Version 2: everything that the Keeper changed in the effects, and the voices. What it does not say stays as it is. */
export interface PackManifestV2 {
  version: 2
  pack_name: string
  /** Each audio file once. The slots and the stingers point to `file`, relative to the folder of the manifest. */
  files: { file: string; title: string; type: AssetType; sound: Pick<Asset, (typeof PACK_SOUND_FIELDS)[number]>; credit: AssetCredit | null }[]
  slots: (Omit<NativeSoundConfig, 'custom_asset_id'> & { file: string | null })[]
  bouts: BoutEffect[]
  stingers: (Pick<Stinger, 'pool_id' | 'enabled' | 'volume' | 'moment'> & { file: string })[]
  voices: CustomVoiceData[]
}

export interface PackSound {
  /** Uses `/`. */
  file: string
  title: string
  type: AssetType
  sound: AssetUpdate
  credit: AssetCredit | null
}
interface Item {
  /** Position in its list, from 0. */
  index: number
}
export interface CheckedPack {
  /** Null when the manifest itself was refused. */
  pack_name: string | null
  slots: (Item & { slot_id: NativeSoundId; update: NativeSoundUpdate; file: PackSound | null })[]
  bouts: (Item & { kind: BoutKind; update: BoutEffectUpdate })[]
  stingers: (Item & { pool_id: StingerPoolId; enabled: boolean; volume: number; moment: StingMoment; file: PackSound })[]
  voices: CustomVoiceData[]
  problems: PackProblem[]
}

/** In characters. */
export const MAX_PACK_LENGTH = 8 * 1024 * 1024
/** Two pools may share a file, so a full pack never has more files than this. */
const MAX_FILES = NATIVE_SOUND_IDS.length + STINGER_POOL_IDS.length * MAX_STINGERS_PER_POOL
const LIMITS: Record<PackList, number> = { files: MAX_FILES, slots: 200, bouts: 200, stingers: MAX_FILES, voices: 1000 }
/** In the order of the screen. */
export const PACK_LISTS = Object.keys(LIMITS) as PackList[]

export const refusePack = (reason: string): CheckedPack =>
  ({ pack_name: null, slots: [], bouts: [], stingers: [], voices: [], problems: [{ index: null, slot_id: null, reason }] })

function readSound(value: unknown): PackSound {
  const data = asRecord(value, 'file')
  const sound = asRecord(data.sound ?? {}, 'sound')
  return {
    file: readPackFile(data.file),
    title: asText(data.title, 'title'),
    type: asOneOf(data.type, 'type', ASSET_TYPES),
    sound: parseAssetUpdate(Object.fromEntries(PACK_SOUND_FIELDS.map((field) => [field, sound[field]]))),
    credit: data.credit === undefined || data.credit === null ? null : readCredit(asRecord(data.credit, 'credit'))
  }
}

/** The item is of something that this version of the app does not have. */
function known<const T extends string>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) throw new EntryError(t('nativeSounds.manifest.unknown'))
  return value as T
}

/** Takes what JSON.parse returned. One bad item does not refuse the others. */
export function checkPack(value: Record<string, unknown>): CheckedPack {
  let pack: CheckedPack
  try {
    pack = { ...refusePack(''), pack_name: readPackName(value.pack_name), problems: [] }
  } catch (error) {
    return refusePack((error as Error).message)
  }
  for (const list of PACK_LISTS) {
    const items = value[list] ?? []
    if (!Array.isArray(items)) return refusePack(t('nativeSounds.manifest.list', { list }))
    if (items.length > LIMITS[list]) return refusePack(t('nativeSounds.manifest.tooManyIn', { list, max: LIMITS[list] }))
  }

  const each = (list: PackList, read: (item: Record<string, unknown>, index: number) => void) => {
    ;((value[list] ?? []) as unknown[]).forEach((item, index) => {
      try {
        read(asRecord(item, list), index)
      } catch (error) {
        const data = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>
        const id = [data.slot_id, data.kind, data.pool_id, data.name, data.file].find((text) => typeof text === 'string') as string | undefined
        // The checks of the IPC speak to the developer
        const reason = error instanceof EntryError ? error.message : t('nativeSounds.manifest.badItem')
        pack.problems.push({ list, index, slot_id: id?.slice(0, 100) ?? null, reason })
      }
    })
  }

  const files = new Map<string, PackSound>()
  const fileKey = (file: string) => file.toLowerCase()
  const fileOf = (name: unknown): PackSound => {
    const found = files.get(fileKey(readPackFile(name)))
    if (!found) throw new EntryError(t('nativeSounds.manifest.fileNotListed'))
    return found
  }
  each('files', (item) => {
    const sound = readSound(item)
    if (files.has(fileKey(sound.file))) throw new EntryError(t('nativeSounds.manifest.repeated'))
    files.set(fileKey(sound.file), sound)
  })
  each('slots', (item, index) => {
    const slot_id = known(item.slot_id, NATIVE_SOUND_IDS)
    if (pack.slots.some((slot) => slot.slot_id === slot_id)) throw new EntryError(t('nativeSounds.manifest.repeated'))
    const mode = asOneOf(item.mode, 'mode', NATIVE_SOUND_MODES)
    const { volume, enabled, dsp_params } = item
    // Never the id of an asset, which is of another database
    const update = { mode, ...parseNativeSoundUpdate(slot_id, { volume, enabled, dsp_params }) }
    pack.slots.push({ index, slot_id, update, file: mode === 'custom' ? fileOf(item.file) : null })
  })
  each('bouts', (item, index) => {
    const kind = known(item.kind, BOUT_KINDS)
    if (pack.bouts.some((bout) => bout.kind === kind)) throw new EntryError(t('nativeSounds.manifest.repeated'))
    pack.bouts.push({ index, kind, update: parseBoutEffectUpdate(item) })
  })
  each('stingers', (item, index) => {
    const pool_id = known(item.pool_id, STINGER_POOL_IDS)
    pack.stingers.push({
      index, pool_id, file: fileOf(item.file), enabled: asBoolean(item.enabled, 'enabled'), volume: asNumber(item.volume, 'volume', 0, MAX_NATIVE_VOLUME),
      // A pack of an older version does not say it
      moment: item.moment === undefined ? 'any' : asOneOf(item.moment, 'moment', STING_MOMENTS)
    })
  })
  each('voices', (item) => pack.voices.push(parseNewVoice(item)))
  return pack
}
