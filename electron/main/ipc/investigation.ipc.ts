import { syncWhisperSeats } from './whisper.ipc.js'
import { ipcMain } from 'electron'
import { InvestigationRepo } from '../../services/db/repositories/investigation.repo.js'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { CollectionRepo } from '../../services/db/repositories/collection.repo.js'
import { PlaylistRepo } from '../../services/db/repositories/playlist.repo.js'
import { ERAS, MAX_BATCH } from '../../../src/shared/asset-metadata.js'
import { CHASE_MUSIC_MODES, CHASE_STYLES } from '../../../src/shared/types/chase.types.js'
import type { InvestigationInput } from '../../../src/shared/types/ipc.js'
import { NOTES_MAX_LENGTH, SOUNDBOARD_SCOPES, TITLE_MAX_LENGTH } from '../../../src/shared/types/investigation.types.js'
import { backUpBeforeDeleting } from './backup.ipc.js'
import { asBoolean, asFlag, asId, asIds, asOneOf, asOptionalText, asRecord, asText } from './validate.js'

const INVESTIGATION_TYPES = ['oneshot', 'campaign'] as const

/** `id` is null while the investigation does not exist, and then it has no playlist. */
export function parseInvestigationUpdate(value: unknown, id: number | null): Partial<InvestigationInput> {
  const data = asRecord(value, 'investigation')
  const update: Partial<InvestigationInput> = {}
  if (data.title !== undefined) update.title = asText(data.title, 'title', TITLE_MAX_LENGTH)
  if (data.type !== undefined) update.type = asOneOf(data.type, 'type', INVESTIGATION_TYPES)
  if (data.notes !== undefined) update.notes = asOptionalText(data.notes, 'notes', NOTES_MAX_LENGTH)
  if (data.era !== undefined) update.era = data.era === null ? null : asOneOf(data.era, 'era', ERAS)
  if (data.default_collection_id !== undefined) update.default_collection_id = asCollection(data.default_collection_id)
  if (data.soundboard_scope !== undefined) update.soundboard_scope = asOneOf(data.soundboard_scope, 'soundboard_scope', SOUNDBOARD_SCOPES)
  if (data.live_voice_enabled !== undefined) update.live_voice_enabled = asFlag(data.live_voice_enabled, 'live_voice_enabled')
  if (data.chase_style !== undefined) update.chase_style = asOneOf(data.chase_style, 'chase_style', CHASE_STYLES)
  if (data.chase_music_mode !== undefined) update.chase_music_mode = asOneOf(data.chase_music_mode, 'chase_music_mode', CHASE_MUSIC_MODES)
  if (data.chase_playlist_id !== undefined) update.chase_playlist_id = asChasePlaylist(data.chase_playlist_id, id)
  if (data.chase_music_asset_id !== undefined) update.chase_music_asset_id = asChaseMusic(data.chase_music_asset_id)
  return update
}

/** A clear message, instead of the one of the foreign key. */
function asCollection(value: unknown): number | null {
  return value === null ? null : CollectionRepo.get(asId(value, 'default_collection_id')).id
}

/** A playlist belongs to one investigation, and the screen of another cannot play it. */
function asChasePlaylist(value: unknown, investigationId: number | null): number | null {
  if (value === null) return null
  const id = asId(value, 'chase_playlist_id')
  const isOwn = investigationId !== null && PlaylistRepo.getByInvestigation(investigationId).some((playlist) => playlist.id === id)
  if (!isOwn) throw new Error(`playlist ${id} not found in the investigation`)
  return id
}

function asChaseMusic(value: unknown): number | null {
  if (value === null) return null
  const id = asId(value, 'chase_music_asset_id')
  const asset = AssetRepo.getById(id)
  if (!asset) throw new Error(`asset ${id} not found`)
  if (asset.type !== 'music') throw new Error(`asset ${id} is not music`)
  return id
}

function asInvestigationId(value: unknown): number {
  const id = asId(value)
  if (!InvestigationRepo.getById(id)) throw new Error(`investigation ${id} not found`)
  return id
}

export function registerInvestigationHandlers(): void {
  ipcMain.handle('investigation:getAll', () => {
    return InvestigationRepo.getAll()
  })

  ipcMain.handle('investigation:create', (_event, value: unknown) => {
    const data = asRecord(value, 'investigation')
    return InvestigationRepo.create({
      ...parseInvestigationUpdate(data, null),
      title: asText(data.title, 'title', TITLE_MAX_LENGTH),
      type: asOneOf(data.type, 'type', INVESTIGATION_TYPES),
      notes: asOptionalText(data.notes, 'notes', NOTES_MAX_LENGTH),
      ...(data.create_collection !== undefined && { create_collection: asBoolean(data.create_collection, 'create_collection') })
    })
  })

  ipcMain.handle('investigation:update', (_event, id: unknown, data: unknown) => {
    const investigationId = asId(id)
    return InvestigationRepo.update(investigationId, parseInvestigationUpdate(data, investigationId))
  })

  ipcMain.handle('investigation:setArchived', (_event, id: unknown, archived: unknown) => {
    return InvestigationRepo.setArchived(asId(id), asBoolean(archived, 'archived'))
  })

  ipcMain.handle('investigation:delete', (_event, id: unknown) => {
    const investigationId = asId(id)
    if (!InvestigationRepo.getById(investigationId)) throw new Error(`investigation ${investigationId} not found`)
    // Nothing else brings it back
    backUpBeforeDeleting()
    InvestigationRepo.remove(investigationId)
    // Its investigators went with it, and so do their links
    syncWhisperSeats()
  })

  ipcMain.handle('investigation:duplicate', (_event, id: unknown) => InvestigationRepo.duplicate(asId(id)))

  ipcMain.handle('investigation:touch', (_event, id: unknown) => InvestigationRepo.touch(asId(id)))

  ipcMain.handle('investigation:getLoadout', (_event, id: unknown) => InvestigationRepo.getLoadout(asInvestigationId(id)))

  ipcMain.handle('investigation:setSoundboard', (_event, id: unknown, assetIds: unknown) =>
    InvestigationRepo.setSoundboard(asInvestigationId(id), asIds(assetIds, 'assetIds', MAX_BATCH)))

  ipcMain.handle('investigation:setVoices', (_event, id: unknown, voicePresetIds: unknown) =>
    InvestigationRepo.setVoices(asInvestigationId(id), asIds(voicePresetIds, 'voicePresetIds', MAX_BATCH)))
}
