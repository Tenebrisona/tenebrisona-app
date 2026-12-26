import { getDb } from '../connection.js'
import { COLLECTION_NAME_MAX_LENGTH } from '../../../../src/shared/asset-metadata.js'
import { CollectionRepo } from './collection.repo.js'
import { copyName } from './copy-name.js'
import { PlaylistRepo } from './playlist.repo.js'
import { SceneRepo } from './scene.repo.js'
import type { InvestigationLoadout, InvestigationSummary } from '../../../../src/shared/types/investigation.types.js'
import type { InvestigationInput, NewInvestigation } from '../../../../src/shared/types/ipc.js'

const SELECT_SUMMARY = `
  SELECT
    i.*,
    COUNT(p.id) AS investigator_count,
    COUNT(CASE WHEN p.status = 'insane' THEN 1 END) AS insane_count,
    COUNT(CASE WHEN p.status = 'dead' THEN 1 END) AS dead_count,
    ROUND(AVG(CASE WHEN p.status <> 'dead' THEN p.sanity END)) AS average_sanity,
    MIN(CASE WHEN p.status <> 'dead' THEN p.sanity END) AS lowest_sanity,
    (SELECT COUNT(*) FROM playlists l WHERE l.investigation_id = i.id) AS playlist_count,
    (SELECT COUNT(*) FROM scenes c WHERE c.investigation_id = i.id) AS scene_count,
    (SELECT COUNT(*) FROM session_logs s WHERE s.investigation_id = i.id) AS event_count,
    (SELECT MAX(s.timestamp) FROM session_logs s WHERE s.investigation_id = i.id AND s.event_type = 'session_start') AS last_session_at,
    (SELECT COUNT(*) FROM assets a WHERE a.missing_flag = 1 AND a.id IN (
      SELECT x.asset_id FROM playlist_items x JOIN playlists l ON l.id = x.playlist_id WHERE l.investigation_id = i.id
      UNION SELECT x.asset_id FROM scene_steps x JOIN scenes c ON c.id = x.scene_id WHERE c.investigation_id = i.id
      UNION SELECT x.asset_id FROM scene_ambience_layers x JOIN scenes c ON c.id = x.scene_id WHERE c.investigation_id = i.id
      UNION SELECT x.asset_id FROM scene_stings x JOIN scenes c ON c.id = x.scene_id WHERE c.investigation_id = i.id
      UNION SELECT x.asset_id FROM scene_music_stems x JOIN scenes c ON c.id = x.scene_id WHERE c.investigation_id = i.id
      UNION SELECT c.music_asset_id FROM scenes c WHERE c.investigation_id = i.id
      UNION SELECT i.chase_music_asset_id
      UNION SELECT b.asset_id FROM investigation_soundboard b WHERE b.investigation_id = i.id
    )) AS missing_asset_count
  FROM investigations i
  LEFT JOIN investigators p ON p.investigation_id = i.id`

function assertFound(changes: number, id: number): void {
  if (changes === 0) throw new Error(`investigation ${id} not found`)
}

export const InvestigationRepo = {
  getAll(): InvestigationSummary[] {
    return getDb()
      .prepare(`${SELECT_SUMMARY} GROUP BY i.id ORDER BY i.created_at DESC, i.id DESC`)
      .all() as InvestigationSummary[]
  },

  getById(id: number): InvestigationSummary | undefined {
    return getDb().prepare(`${SELECT_SUMMARY} WHERE i.id = ? GROUP BY i.id`).get(id) as InvestigationSummary | undefined
  },

  create({ create_collection = false, ...data }: NewInvestigation): InvestigationSummary {
    const db = getDb()
    return db.transaction(() => {
      const { lastInsertRowid } = db
        .prepare(`INSERT INTO investigations (title, type, notes, era, default_collection_id, soundboard_scope, live_voice_enabled,
            chase_style, chase_music_mode, chase_playlist_id, chase_music_asset_id)
          VALUES (@title, @type, @notes, @era, @default_collection_id, @soundboard_scope, @live_voice_enabled,
            @chase_style, @chase_music_mode, @chase_playlist_id, @chase_music_asset_id)`)
        .run({
          era: null, default_collection_id: null, soundboard_scope: 'all', live_voice_enabled: 1,
          chase_style: 'foot', chase_music_mode: 'keep', chase_playlist_id: null, chase_music_asset_id: null, ...data
        })
      const id = lastInsertRowid as number
      if (create_collection) {
        const collection = CollectionRepo.create({ name: data.title.slice(0, COLLECTION_NAME_MAX_LENGTH).trim(), investigation_id: id })
        InvestigationRepo.update(id, { default_collection_id: collection.id, soundboard_scope: 'collection' })
      }
      return InvestigationRepo.getById(id)!
    })()
  },

  /** Omitted fields keep their value. Column names never come from the caller. */
  update(id: number, data: Partial<InvestigationInput>): void {
    const current = InvestigationRepo.getById(id)
    if (!current) throw new Error(`investigation ${id} not found`)
    const {
      title, type, notes, era, default_collection_id, soundboard_scope, live_voice_enabled,
      chase_style, chase_music_mode, chase_playlist_id, chase_music_asset_id
    } = { ...current, ...data }
    getDb()
      .prepare(`UPDATE investigations SET title = @title, type = @type, notes = @notes, era = @era,
        default_collection_id = @default_collection_id, soundboard_scope = @soundboard_scope, live_voice_enabled = @live_voice_enabled,
        chase_style = @chase_style, chase_music_mode = @chase_music_mode, chase_playlist_id = @chase_playlist_id,
        chase_music_asset_id = @chase_music_asset_id WHERE id = @id`)
      .run({
        id, title, type, notes, era, default_collection_id, soundboard_scope, live_voice_enabled,
        chase_style, chase_music_mode, chase_playlist_id, chase_music_asset_id
      })
  },

  touch(id: number): void {
    assertFound(getDb().prepare("UPDATE investigations SET last_opened_at = datetime('now') WHERE id = ?").run(id).changes, id)
  },

  getLoadout(id: number): InvestigationLoadout {
    const db = getDb()
    return {
      asset_ids: db.prepare('SELECT asset_id FROM investigation_soundboard WHERE investigation_id = ? ORDER BY position ASC, asset_id ASC').pluck().all(id) as number[],
      voice_preset_ids: db.prepare('SELECT voice_preset_id FROM investigation_voices WHERE investigation_id = ? ORDER BY voice_preset_id').pluck().all(id) as number[]
    }
  },

  /** Replaces the whole list. All or nothing. */
  setSoundboard(id: number, assetIds: readonly number[]): void {
    const db = getDb()
    db.transaction(() => {
      db.prepare('DELETE FROM investigation_soundboard WHERE investigation_id = ?').run(id)
      const insert = db.prepare('INSERT INTO investigation_soundboard (investigation_id, asset_id, position) VALUES (?, ?, ?)')
      assetIds.forEach((assetId, position) => insert.run(id, assetId, position))
    })()
  },

  /** Replaces the whole list. All or nothing. */
  setVoices(id: number, voicePresetIds: readonly number[]): void {
    const db = getDb()
    db.transaction(() => {
      db.prepare('DELETE FROM investigation_voices WHERE investigation_id = ?').run(id)
      const insert = db.prepare('INSERT INTO investigation_voices (investigation_id, voice_preset_id) VALUES (?, ?)')
      for (const presetId of voicePresetIds) insert.run(id, presetId)
    })()
  },

  /** Its preparation, without the people and the timeline. The sounds and the collection are shared, never copied. All or nothing. */
  duplicate(id: number): InvestigationSummary {
    return getDb().transaction(() => {
      const original = InvestigationRepo.getById(id)
      if (!original) throw new Error(`investigation ${id} not found`)
      const { title, type, notes, era, default_collection_id, soundboard_scope, live_voice_enabled, chase_style, chase_music_mode, chase_music_asset_id } = original
      const copy = InvestigationRepo.create({
        title: copyName(title), type, notes, era, default_collection_id, soundboard_scope, live_voice_enabled, chase_style, chase_music_mode, chase_music_asset_id
      })
      const playlists = new Map(PlaylistRepo.getByInvestigation(id).map((playlist) => [playlist.id, PlaylistRepo.duplicate(playlist.id, copy.id).id]))
      if (original.chase_playlist_id !== null) {
        InvestigationRepo.update(copy.id, { chase_playlist_id: playlists.get(original.chase_playlist_id) ?? null })
      }
      for (const scene of SceneRepo.getByInvestigation(id)) {
        const input = { ...scene, investigation_id: copy.id }
        // The scene plays the copy of its playlist, and not the original one
        if (input.kind === 'continuous' && input.playlist_id !== null) input.playlist_id = playlists.get(input.playlist_id) ?? null
        SceneRepo.create(input)
      }
      const { asset_ids, voice_preset_ids } = InvestigationRepo.getLoadout(id)
      InvestigationRepo.setSoundboard(copy.id, asset_ids)
      InvestigationRepo.setVoices(copy.id, voice_preset_ids)
      return InvestigationRepo.getById(copy.id)!
    })()
  },

  setArchived(id: number, archived: boolean): void {
    const { changes } = getDb().prepare('UPDATE investigations SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id)
    assertFound(changes, id)
  },

  /** Investigators, playlists and session logs go with it (ON DELETE CASCADE). */
  remove(id: number): void {
    const { changes } = getDb().prepare('DELETE FROM investigations WHERE id = ?').run(id)
    assertFound(changes, id)
  }
}
