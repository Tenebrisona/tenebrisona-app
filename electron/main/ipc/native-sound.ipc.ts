import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { ipcMain } from 'electron'
import { getDb } from '../../services/db/connection.js'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { NativeSoundRepo } from '../../services/db/repositories/native-sound.repo.js'
import { resolveAudioFile } from '../../services/audio-file.service.js'
import { listNativeRecordings } from '../../services/native-recordings.js'
import { discardFreshCopies, isInside, prepareFile } from '../../services/library-files.service.js'
import type { PreparedFile } from '../../services/library-files.service.js'
import {
  MAX_MANIFEST_LENGTH, MAX_NATIVE_VOLUME, NATIVE_SOUND_IDS, NATIVE_SOUND_MODES, NATIVE_SOUND_RULES, packVolume, parseManifest
} from '../../../src/shared/native-sounds.js'
import type { CheckedManifest, NativeSoundId, NativeSoundUpdate, PackEntry } from '../../../src/shared/native-sounds.js'
import type { PackImportResult } from '../../../src/shared/types/ipc.js'
import { choosePath } from './dialogs.js'
import { libraryFolder } from './library-files.ipc.js'
import { readSettings } from './settings.ipc.js'
import { asBoolean, asId, asNumber, asOneOf, asRecord } from './validate.js'
import { t } from '../../../src/shared/i18n/index.js'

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

async function readManifest(path: string): Promise<CheckedManifest> {
  // A character takes up to 4 bytes. A huge file is refused before it goes to memory.
  const isHuge = (await stat(path)).size > MAX_MANIFEST_LENGTH * 4
  return parseManifest(isHuge ? ' '.repeat(MAX_MANIFEST_LENGTH + 1) : await readFile(path, 'utf8'))
}

/** The path of an entry on the disk, or the reason why it cannot be used. */
async function locateEntry(folder: string, { file }: PackEntry): Promise<{ path: string } | { reason: string }> {
  try {
    // Resolves the links, which could lead out of the folder
    const path = await resolveAudioFile(join(folder, file))
    return isInside(folder, path) ? { path } : { reason: t('system.linkOutside') }
  } catch (error) {
    const isMissing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { reason: t(isMissing ? 'system.notInPack' : 'system.packOpenFailed', { file }) }
  }
}

const titleOf = (file: string): string => basename(file, extname(file)).trim().slice(0, 200) || t('system.packSound')

/** Links one file to its slot. A sound that was already in the library keeps its cut, its type and its volume. */
function linkEntry(pack_name: string, entry: PackEntry, { path, size }: PreparedFile): PackImportResult['mapped'][number] {
  const { slot_id, start_ms, end_ms, license, source_url, author } = entry
  const existing = AssetRepo.getByPath(path)
  // The type is how the library tells what repeats
  const { id } = existing ?? AssetRepo.create({ title: titleOf(entry.file), type: entry.loop ? 'ambience' : 'sfx', file_path: path, file_size: size, is_native_only: 1 })
  if (existing) AssetRepo.saveFileChecks([{ id, file_path: existing.file_path!, size }])
  else AssetRepo.update(id, { start_ms, end_ms })
  AssetRepo.setCredit(id, { pack_name, license, source_url, author })
  NativeSoundRepo.update(slot_id, {
    // `enabled` stays: a slot that starts off, such as level 1, only plays if the Keeper turns it on
    mode: 'custom', custom_asset_id: id, volume: packVolume(entry)
  })
  return { slot_id, asset: AssetRepo.getById(id)!, isNew: !existing }
}

async function importPack(manifestPath: string): Promise<PackImportResult> {
  const { pack_name, entries, problems: refused } = await readManifest(manifestPath)
  const folder = await realpath(dirname(manifestPath))
  const options = { folder: libraryFolder(), copy: readSettings().copyImportsToLibrary }
  const ready: { entry: PackEntry; file: PreparedFile }[] = []
  try {
    for (const entry of entries) {
      const located = await locateEntry(folder, entry)
      if ('path' in located) ready.push({ entry, file: await prepareFile(located.path, options) })
      else refused.push({ index: entry.index, slot_id: entry.slot_id, reason: located.reason })
    }
    const mapped = getDb().transaction(() => ready.map(({ entry, file }) => linkEntry(pack_name!, entry, file)))()
    return {
      pack_name,
      mapped,
      refused: refused.sort((a, b) => (a.index ?? -1) - (b.index ?? -1)),
      synthetic: NativeSoundRepo.getAll().filter(({ mode }) => mode === 'synthetic').map(({ slot_id }) => slot_id)
    }
  } catch (error) {
    await discardFreshCopies(ready.map(({ file }) => file))
    throw error
  }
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

  ipcMain.handle('nativeSound:importPack', async (event) => {
    const path = await choosePath(event, {
      title: t('system.chooseManifest'), properties: ['openFile'], filters: [{ name: t('system.manifestFilter'), extensions: ['json'] }]
    })
    return path === null ? null : importPack(path)
  })
}
