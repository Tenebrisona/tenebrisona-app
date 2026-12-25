import { stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { app, ipcMain } from 'electron'
import { queueMissingCovers, queueNewCover } from '../../services/cover-art.service.js'
import { NO_METADATA, readEmbeddedMetadata } from '../../services/embedded-metadata.js'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { resolveAudioFile } from '../../services/audio-file.service.js'
import {
  checkLibraryFiles, discardFreshCopies, findByName, nameKey, prepareFile
} from '../../services/library-files.service.js'
import type { FoundFile } from '../../services/library-files.service.js'
import { MEASURE_RANGES } from '../../../src/shared/asset-metadata.js'
import { classifySound } from '../../../src/shared/classify-sound.js'
import { AUDIO_MIME_TYPES } from '../../../src/shared/local-audio.js'
import { ASSET_TYPES } from '../../../src/shared/types/investigation.types.js'
import type { Asset } from '../../../src/shared/types/investigation.types.js'
import type { ImportResult, RelinkFolderResult, RelinkResult, UnresolvedReason } from '../../../src/shared/types/ipc.js'
import { choosePath } from './dialogs.js'
import { readSettings } from './settings.ipc.js'
import { asBoolean, asId, asInteger, asOneOf, asRecord, asText } from './validate.js'
import { t } from '../../../src/shared/i18n/index.js'

export const libraryFolder = (): string => join(app.getPath('userData'), 'library')

const audioFilter = () => ({ name: t('system.audioFilter'), extensions: Object.keys(AUDIO_MIME_TYPES).map((extension) => extension.slice(1)) })

/** Some programs write it in every file. The name of the file says more. */
const GENERIC_TITLE = /^(?:untitled|unknown|desconhecid[oa]|(?:audio )?(?:track|faixa))[\s\d#._-]*$/i

async function importAsset(value: unknown): Promise<ImportResult> {
  const data = asRecord(value, 'asset')
  const title = asText(data.title, 'title')
  const chosen = asOneOf(data.type, 'type', [...ASSET_TYPES, 'auto'])
  const duration_ms = data.duration_ms === undefined || data.duration_ms === null
    ? null : asInteger(data.duration_ms, 'duration_ms', MEASURE_RANGES.duration_ms.min, MEASURE_RANGES.duration_ms.max)
  const isNativeOnly = data.native_only !== undefined && asBoolean(data.native_only, 'native_only')
  const original = await resolveAudioFile(data.file_path)
  const metadata = await readEmbeddedMetadata(original).catch((error) => {
    console.error('Could not read what a file says of itself', error)
    return NO_METADATA
  })
  const { artist, album } = metadata
  const type = chosen !== 'auto' ? chosen
    : classifySound({ duration_ms, name: `${metadata.title ?? ''} ${basename(original)}`, folder: dirname(original), artist, album })
  const file = await prepareFile(original, { folder: libraryFolder(), copy: readSettings().copyImportsToLibrary })
  try {
    // No await from here on, so that two imports of the same file cannot both pass
    const existing = AssetRepo.getByPath(file.path)
    if (!existing) {
      const asset = AssetRepo.transaction(() => {
        const { id } = AssetRepo.create({
          title: isNativeOnly || !metadata.title || GENERIC_TITLE.test(metadata.title) ? title : metadata.title, type,
          file_path: file.path, file_size: file.size, is_native_only: isNativeOnly ? 1 : 0, original_filename: basename(original)
        })
        AssetRepo.update(id, { artist, album, bpm: metadata.bpm, key: metadata.key, duration_ms })
        return AssetRepo.getById(id)!
      })
      return { asset, isNew: true }
    }
    if (!isNativeOnly) {
      // Until now it had the type that its slot asked for, and not one that the Keeper chose
      if (existing.is_native_only === 1) AssetRepo.update(existing.id, { type })
      AssetRepo.addToLibrary(existing.id)
    }
    AssetRepo.saveFileChecks([{ id: existing.id, file_path: existing.file_path!, size: file.size }])
    return { asset: AssetRepo.getById(existing.id)!, isNew: false }
  } catch (error) {
    await discardFreshCopies([file])
    throw error
  }
}

function getAsset(id: number): Asset {
  const asset = AssetRepo.getById(id)
  if (!asset) throw new Error(`asset ${id} not found`)
  return asset
}

async function relinkTo(id: number, chosen: string): Promise<RelinkResult> {
  let file: FoundFile
  try {
    const path = await resolveAudioFile(chosen)
    file = { path, size: (await stat(path)).size }
  } catch {
    return { status: 'refused', message: t('system.cannotOpenAudio') }
  }
  // No await between the check and the change
  const owner = AssetRepo.getByPath(file.path, id)
  if (owner) return { status: 'refused', message: t('system.alreadyInLibrary', { title: owner.title }) }
  AssetRepo.relink(id, file.path, file.size)
  return { status: 'relinked', asset: getAsset(id) }
}

/** The one file that can only be this asset, or why there is none. */
function matchFile({ id, file_size }: Asset, found: FoundFile[]): FoundFile | UnresolvedReason {
  if (found.length === 0) return 'not_found'
  if (file_size === null) return 'unknown_size'
  const same = found.filter(({ size }) => size === file_size)
  if (same.length === 0) return 'different_size'
  if (same.length > 1) return 'ambiguous'
  return AssetRepo.isPathTaken(same[0].path, id) ? 'in_use' : same[0]
}

async function relinkFolder(folder: string): Promise<RelinkFolderResult> {
  await checkLibraryFiles()
  const missing = AssetRepo.getAll().filter(({ missing_flag, file_path }) => missing_flag === 1 && file_path !== null)
  const found = await findByName(folder, new Set(missing.map(({ file_path }) => nameKey(file_path!))))
  const matches = missing.map((asset) => ({ asset, match: matchFile(asset, found.get(nameKey(asset.file_path!)) ?? []) }))

  const result: RelinkFolderResult = { relinked: [], unresolved: [] }
  /** How many sounds each file was matched with. */
  const claims = new Map<string, number>()
  for (const { match } of matches) if (typeof match !== 'string') claims.set(match.path, (claims.get(match.path) ?? 0) + 1)
  // The library may have changed while the folder was read
  AssetRepo.transaction(() => {
    for (const { asset, match } of matches) {
      const leave = (reason: UnresolvedReason) => result.unresolved.push({ asset_id: asset.id, title: asset.title, reason })
      if (typeof match === 'string') leave(match)
      // One file cannot be two assets, and nothing tells which one it is
      else if (claims.get(match.path)! > 1) leave('ambiguous')
      else {
        const current = AssetRepo.getById(asset.id)
        if (current?.file_path !== asset.file_path) continue
        if (AssetRepo.isPathTaken(match.path, asset.id)) leave('in_use')
        else {
          AssetRepo.relink(asset.id, match.path, match.size)
          result.relinked.push({ ...current, file_path: match.path, file_size: match.size, missing_flag: 0 })
        }
      }
    }
  })
  return result
}

export function registerLibraryFileHandlers(): void {
  ipcMain.handle('asset:import', async (_event, data: unknown) => {
    const result = await importAsset(data)
    // The library may use a copy, and the image is beside the original
    queueNewCover(result.asset.id, String(asRecord(data, 'asset').file_path))
    return result
  })

  ipcMain.handle('asset:checkFiles', async () => {
    await checkLibraryFiles()
    queueMissingCovers()
    return AssetRepo.getAll()
  })

  ipcMain.handle('asset:relink', async (event, value: unknown): Promise<RelinkResult> => {
    const { id, title } = getAsset(asId(value))
    const chosen = await choosePath(event, { title: t('system.locate', { title }), properties: ['openFile'], filters: [audioFilter()] })
    return chosen === null ? { status: 'canceled' } : relinkTo(id, chosen)
  })

  ipcMain.handle('asset:relinkFolder', async (event) => {
    const folder = await choosePath(event, { title: t('system.missingFolder'), properties: ['openDirectory'] })
    return folder === null ? null : relinkFolder(folder)
  })
}
