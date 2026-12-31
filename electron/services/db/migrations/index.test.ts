import Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_ASSET_METADATA } from '../../../../src/shared/asset-metadata.js'
import { DEFAULT_ASSET_SOUND } from '../../../../src/shared/asset-sound.js'
import { backupPath, openDatabase } from '../open.js'
import { appliedVersion, LATEST_VERSION, runMigrations } from './index.js'
import { BOUT_SPATIAL_PATHS } from '../../../../src/shared/psychological.js'
import { SPATIAL_PATHS } from '../../../../src/shared/spatial.js'

/** What the later versions add to an asset. */
const NEW_COLUMNS = {
  missing_flag: 0, file_size: null, is_native_only: 0, cover_file: null, cover_source: null, cover_credit_json: null, ...DEFAULT_ASSET_SOUND,
  ...DEFAULT_ASSET_METADATA, original_filename: null, created_at: null, duration_ms: null, measured_lufs: null, peak_db: null, first_sound_ms: null
}

/** A database as version 5 of the schema left it, before the notes column. */
function createOldDatabase(): Database.Database {
  const db = new Database(':memory:')
  runMigrations(db, 5)
  db.exec(`
    INSERT INTO investigations (id, title, type, created_at, archived) VALUES
      (1, 'Nova Campanha', 'campaign', '2026-12-23 00:54:05', 0),
      (2, 'One-shot', 'oneshot', '2026-12-23 00:54:06', 1);
    INSERT INTO assets (id, title, file_path, type, volume) VALUES (7, 'Chuva', 'C:\\sons\\chuva.mp3', 'ambience', 0.4);
  `)
  return db
}

it('adds notes without changing the existing investigations', () => {
  const db = createOldDatabase()
  runMigrations(db)
  runMigrations(db)
  expect(db.prepare('SELECT * FROM investigations ORDER BY id').all()).toMatchObject([
    { id: 1, title: 'Nova Campanha', type: 'campaign', created_at: '2026-12-23 00:54:05', archived: 0, notes: '' },
    { id: 2, title: 'One-shot', type: 'oneshot', created_at: '2026-12-23 00:54:06', archived: 1, notes: '' }
  ])
})

it('adds tags without changing the existing assets', () => {
  const db = createOldDatabase()
  const before = db.prepare('SELECT * FROM assets').all() as object[]
  runMigrations(db)
  expect(before).toHaveLength(1)
  expect(db.prepare('SELECT * FROM assets').all()).toEqual(before.map((row) => ({ ...row, ...NEW_COLUMNS })))
  expect(db.prepare('SELECT * FROM asset_tags').all()).toEqual([])
})

it('repairs a database from a test build, where version 7 was the settings table', () => {
  const db = new Database(':memory:')
  runMigrations(db, 7)
  db.exec(`
    DROP TABLE asset_tags;
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings (key, value) VALUES ('motion', 'full');
  `)
  runMigrations(db)
  expect(db.prepare('SELECT * FROM asset_tags').all()).toEqual([])
  expect(db.prepare('SELECT * FROM settings').all()).toEqual([{ key: 'motion', value: 'full' }])
})

it('gives a mind to the existing investigators, from any old version', () => {
  for (const version of [5, 6, 7, 8]) {
    const db = new Database(':memory:')
    runMigrations(db, version)
    db.exec(`
      INSERT INTO investigations (id, title, type) VALUES (1, 'A', 'campaign');
      INSERT INTO investigators (investigation_id, player_name, character_name, sanity, status) VALUES
        (1, 'J', 'Sã', 70, 'alive'), (1, 'J', 'Insana', 31, 'insane'), (1, 'J', 'Zerada', 0, 'alive'),
        (1, 'J', 'Morta', 45, 'dead'), (1, 'J', 'Padrão', 100, 'alive');
    `)
    runMigrations(db)
    runMigrations(db)
    const rows = db.prepare('SELECT character_name, sanity, status, mythos, day_start, day_loss, phase_json FROM investigators')
    expect(rows.raw().all()).toEqual([
      ['Sã', 70, 'alive', 0, 70, 0, '{"name":"sane"}'],
      ['Insana', 31, 'insane', 0, 31, 0, '{"name":"latent","insanity":{"type":"indefinite"}}'],
      ['Zerada', 0, 'insane', 0, 0, 0, '{"name":"permanent"}'],
      ['Morta', 45, 'dead', 0, 45, 0, '{"name":"sane"}'],
      ['Padrão', 99, 'alive', 0, 99, 0, '{"name":"sane"}']
    ])
  }
})

it('adds scenes to a database of version 9, without changing the rest', () => {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, 9)
  db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'A', 'campaign');
    INSERT INTO assets (id, title, type) VALUES (7, 'Chuva', 'ambience');
    INSERT INTO playlists (id, investigation_id, name) VALUES (3, 1, 'Noite');
    INSERT INTO playlist_items (playlist_id, asset_id) VALUES (3, 7);
  `)
  const read = () => ['investigations', 'assets', 'playlists', 'playlist_items'].map((table) => db.prepare(`SELECT * FROM ${table}`).all())
  const before = read()
  runMigrations(db, 10)
  runMigrations(db, 10)
  expect(appliedVersion(db)).toBe(10)
  expect(read()).toEqual(before)
  db.exec(`
    INSERT INTO scenes (id, investigation_id, name) VALUES (1, 1, 'Porta');
    INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (1, 0, 'loop_start', 7);
    INSERT INTO scene_steps (scene_id, position, kind, level) VALUES (1, 1, 'level', 3);
  `)
  const insert = (columns: string, values: string) => () =>
    db.exec(`INSERT INTO scene_steps (scene_id, position, ${columns}) VALUES (1, 2, ${values})`)
  expect(insert('kind', "'effect'")).toThrow('CHECK')
  expect(insert('kind, asset_id', "'stop_all', 7")).toThrow('CHECK')
  expect(insert('kind, level', "'level', 4")).toThrow('CHECK')
  expect(insert('kind', "'other'")).toThrow('CHECK')
})

describe.each([5, 6, 7, 8, 9, 10])('a full database of version %i', (version) => {
  let dir: string
  let path: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tenebrisona-migration-'))
    path = join(dir, 'tenebrisona.db')
    return () => rmSync(dir, { recursive: true, force: true })
  })

  /** At least one row in every table that the version has. */
  function fill(db: Database.Database): void {
    db.exec(`
      INSERT INTO investigations (id, title, type, created_at, archived) VALUES
        (1, 'Máscaras', 'campaign', '2026-01-02 03:04:05', 0), (2, 'A Assombração', 'oneshot', '2026-02-03 04:05:06', 1);
      INSERT INTO investigators (id, investigation_id, player_name, character_name, sanity, status) VALUES
        (4, 1, 'Ana', 'Harvey', 62, 'alive'), (5, 1, 'Bia', 'Ruth', 31, 'dead');
      INSERT INTO assets (id, title, file_path, type, volume, start_ms, end_ms, bpm, key) VALUES
        (7, 'Chuva', 'C:\\sons\\chuva.mp3', 'ambience', 0.4, 1500, 9000, 92.5, 'F#m'), (8, 'Grito', 'C:\\sons\\grito.wav', 'sfx', 1, 0, NULL, NULL, NULL);
      INSERT INTO playlists (id, investigation_id, name, mode) VALUES (3, 1, 'Noite', 'oneshot');
      INSERT INTO playlist_items (id, playlist_id, asset_id, position) VALUES (9, 3, 7, 0), (10, 3, 8, 1);
      INSERT INTO session_logs (id, investigation_id, timestamp, event_type, payload_json) VALUES
        (11, 1, '2026-01-02 20:00:00.250', 'sfx_fired', '{"title":"Grito"}');
    `)
    if (version >= 6) db.exec("UPDATE investigations SET notes = 'Cairo, 1925' WHERE id = 1")
    if (version >= 7) db.exec("INSERT INTO asset_tags (id, asset_id, tag) VALUES (12, 7, 'Água'), (13, 7, 'Noite')")
    if (version >= 8) db.exec("INSERT INTO settings (key, value) VALUES ('motion', 'reduced'), ('masterVolume', '0.4')")
    if (version >= 9) {
      db.exec(`UPDATE investigators SET mythos = 5, day_start = 70, day_loss = 8,
        phase_json = '{"name":"latent","insanity":{"type":"temporary","hours":3}}' WHERE id = 4`)
    }
    if (version >= 10) {
      db.exec(`
        INSERT INTO scenes (id, investigation_id, name) VALUES (14, 1, 'Porta');
        INSERT INTO scene_steps (id, scene_id, position, delay_ms, kind, asset_id, level) VALUES
          (15, 14, 0, 0, 'effect', 8, NULL), (16, 14, 1, 500, 'level', NULL, 3);
      `)
    }
  }

  const tablesOf = (db: Database.Database) =>
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_migrations' ORDER BY name")
      .pluck().all() as string[]
  const read = (db: Database.Database, tables: string[]) =>
    Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all() as object[]]))

  it('keeps every row, has a readable copy, and does nothing when it opens again', () => {
    const old = new Database(path)
    old.pragma('foreign_keys = ON')
    runMigrations(old, version)
    fill(old)
    const tables = tablesOf(old)
    const before = read(old, tables)
    old.close()
    for (const table of tables) expect(before[table].length, table).toBeGreaterThan(0)

    const db = openDatabase(path)
    expect(appliedVersion(db)).toBe(LATEST_VERSION)
    const after = read(db, tables)
    for (const table of tables) {
      // New columns are fine; the old ones keep their values
      const expected = before[table].map((row) => expect.objectContaining(row))
      expect(after[table], table).toEqual(expected)
    }
    expect(after.assets).toEqual(before.assets.map((row) => ({ ...row, ...NEW_COLUMNS })))
    expect(read(db, ['native_sound_configs', 'asset_credits', 'voice_presets']))
      .toEqual({ native_sound_configs: [], asset_credits: [], voice_presets: [] })
    expect(db.pragma('foreign_key_check')).toEqual([])
    const whole = read(db, [...tablesOf(db), '_migrations'])
    db.close()

    const copy = new Database(backupPath(path, version), { readonly: true })
    expect(appliedVersion(copy)).toBe(version)
    expect(read(copy, tables)).toEqual(before)
    copy.close()

    const again = openDatabase(path)
    expect(read(again, [...tablesOf(again), '_migrations'])).toEqual(whole)
    again.close()
    expect(readdirSync(dir).filter((name) => name.includes('.bak'))).toEqual([basename(backupPath(path, version))])
  })
})

describe('version 15, over a full database of version 14', () => {
  let db: Database.Database
  beforeEach(() => {
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, 14)
    db.exec(`
      INSERT INTO investigations (id, title, type) VALUES (1, 'Cairo', 'campaign');
      INSERT INTO assets (id, title, type) VALUES
        (1, 'Do pacote', 'ambience'), (2, 'Só no slot', 'sfx'), (3, 'Do pacote, na playlist', 'music'), (4, 'No slot e na cena', 'sfx'), (5, 'Comum', 'music'),
        (6, 'No slot, com etiqueta', 'sfx');
      INSERT INTO asset_tags (asset_id, tag) VALUES (6, 'porta');
      INSERT INTO asset_credits SELECT id, 'Noite', 'CC0', 'https://a.b', 'Ana' FROM assets WHERE id IN (1, 3);
      INSERT INTO playlists (id, investigation_id, name) VALUES (1, 1, 'L');
      INSERT INTO playlist_items (playlist_id, asset_id) VALUES (1, 3);
      INSERT INTO scenes (id, investigation_id, name) VALUES (1, 1, 'Porta');
      INSERT INTO scene_steps (scene_id, position, kind, asset_id, level) VALUES (1, 0, 'effect', 4, NULL), (1, 1, 'level', NULL, 2);
    `)
  })
  const slot = (id: string, volume: number, asset: number | null = null, params = '{}') =>
    db.prepare('INSERT INTO native_sound_configs (slot_id, mode, custom_asset_id, volume, dsp_params_json) VALUES (?, ?, ?, ?, ?)')
      .run(id, asset === null ? 'synthetic' : 'custom', asset, volume, params)
  const configs = () => db.prepare('SELECT slot_id, volume, enabled FROM native_sound_configs ORDER BY slot_id').all()

  it('sets apart only the sounds of the app that no campaign uses', () => {
    slot('mythos.level2_drone', 1, 2)
    slot('sanity.vinyl_glitch', 1, 4)
    slot('sanity.whispers_mid', 1)
    // The Keeper organized it in the library
    slot('madness.phobia_sting', 1, 6)
    runMigrations(db)
    expect(db.prepare('SELECT id FROM assets WHERE is_native_only = 1 ORDER BY id').pluck().all()).toEqual([1, 2])
    expect(db.pragma('foreign_key_check')).toEqual([])
  })

  it('turns off a loud level 1 that came from a pack', () => {
    slot('mythos.level1_bed', 1, 1)
    runMigrations(db)
    expect(configs()).toEqual([{ slot_id: 'mythos.level1_bed', volume: 1, enabled: 0 }])
  })

  it.each([['quiet', 0.3, 1], ['chosen by the Keeper', 1, 2]])('leaves a level 1 that is %s', (_name, volume, asset) => {
    slot('mythos.level1_bed', volume, asset)
    runMigrations(db)
    expect(configs()).toEqual([{ slot_id: 'mythos.level1_bed', volume, enabled: 1 }])
  })

  it('brings the saved defaults of a pushed roll to the new mix, and leaves what was chosen', () => {
    slot('push.success_chord', 1, 1)
    slot('push.fail_impact', 0.4, 1)
    slot('push.tension_loop', 1, null, '{"start_bpm":70,"rise_seconds":25,"start_volume":0.35}')
    runMigrations(db)
    expect(configs()).toMatchObject([{ volume: 0.4 }, { volume: 0.65 }, { volume: 1 }])
    const params = () => JSON.parse(db.prepare("SELECT dsp_params_json FROM native_sound_configs WHERE slot_id = 'push.tension_loop'").pluck().get() as string) as unknown
    expect(params()).toEqual({ start_bpm: 70, rise_seconds: 13, start_volume: 0.7 })
  })

  it('survives settings that cannot be read, and keeps a tension that the Keeper chose', () => {
    slot('push.tension_loop', 1, null, '{broken')
    expect(() => runMigrations(db)).not.toThrow()
    expect(db.prepare('SELECT dsp_params_json FROM native_sound_configs').pluck().all()).toEqual(['{broken'])
  })

  it('drops a sting with its file, and refuses the same one twice in a pool', () => {
    runMigrations(db)
    const add = db.prepare("INSERT INTO psychological_stingers (pool_id, asset_id) VALUES ('phobia', ?)")
    add.run(2)
    expect(() => add.run(2)).toThrow('UNIQUE')
    db.exec('DELETE FROM assets WHERE id = 2')
    expect(db.prepare('SELECT * FROM psychological_stingers').all()).toEqual([])
  })
})

describe('version 16, over a full database of version 15', () => {
  let db: Database.Database
  beforeEach(() => {
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, 15)
    db.exec(`
      INSERT INTO investigations (id, title, type) VALUES (1, 'Arkham', 'campaign');
      INSERT INTO assets (id, title, type, file_path, volume, start_ms, end_ms, bpm, key, pan, fade_in_ms, retrigger_mode, cover_file, cover_source)
        VALUES (1, 'Valsa', 'music', '/a.mp3', 0.4, 1500, 9000, 92.5, 'F#m', -0.5, 200, 'overlap', 'a.png', 'web'),
          (2, 'Porta', 'sfx', '/b.wav', 1, 0, NULL, NULL, NULL, 0, 0, 'toggle', NULL, 'none');
      INSERT INTO asset_tags (asset_id, tag) VALUES (2, 'madeira');
      INSERT INTO psychological_stingers (pool_id, asset_id) VALUES ('phobia', 2);
      INSERT INTO voice_presets (id, name, pitch_semitones, formant_shift, bubble_rate, bubble_depth, distortion_drive, echo_delay_ms,
        echo_feedback, stereo_spread, reverb_mix, eq_low_db, eq_mid_db, eq_high_db, target_lufs, output_gain, quick_knobs)
        VALUES (1, 'Coisa', -7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -18, 1, '[]');
    `)
  })
  const rows = (table: string) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Record<string, unknown>[]

  it('keeps everything that was there, and says nothing about the rest', () => {
    const tables = ['investigations', 'assets', 'asset_tags', 'psychological_stingers', 'voice_presets']
    const before = tables.map(rows)
    runMigrations(db)
    expect(tables.map(rows)).toMatchObject(before)
    expect(rows('assets')[0]).toMatchObject({
      original_filename: null, duration_ms: null, measured_lufs: null, peak_db: null, created_at: null, favorite: 0, keeper_notes: '', era: null,
      intensity: null, color_accent: 'default', intro_end_ms: null, linked_voice_preset_id: null, pan_jitter: 0
    })
    expect(rows('voice_presets')[0]).toMatchObject({ npc_role: '', campaign_hint: '', acting_notes: '' })
    expect(db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses what the app would not know how to use', () => {
    runMigrations(db)
    for (const change of ['favorite = 2', 'intensity = 4', 'intensity = 0', "mythos_affinity = 'level4'", "layer_role = 'x'"]) {
      expect(() => db.exec(`UPDATE assets SET ${change}`), change).toThrow('CHECK')
    }
    expect(() => db.exec('UPDATE assets SET linked_voice_preset_id = 99')).toThrow('FOREIGN KEY')
  })

  it('keeps a sound without its voice, and a collection without its investigation or its sounds', () => {
    runMigrations(db)
    db.exec(`
      UPDATE assets SET linked_voice_preset_id = 1 WHERE id = 2;
      INSERT INTO collections (id, name, investigation_id) VALUES (1, 'Porto', 1);
      INSERT INTO collection_assets VALUES (1, 1), (1, 2);
      DELETE FROM voice_presets WHERE id = 1;
      DELETE FROM investigations WHERE id = 1;
      DELETE FROM assets WHERE id = 1;
    `)
    expect(rows('assets')).toMatchObject([{ id: 2, linked_voice_preset_id: null }])
    expect(rows('collections')).toMatchObject([{ id: 1, name: 'Porto', investigation_id: null, created_at: expect.any(String) }])
    expect(db.prepare('SELECT * FROM collection_assets').all()).toEqual([{ collection_id: 1, asset_id: 2 }])
    db.exec('DELETE FROM collections')
    expect(db.prepare('SELECT * FROM collection_assets').all()).toEqual([])
    expect(rows('assets')).toHaveLength(1)
  })
})

it('gives investigators a place for their actor, and leaves the ones from version 16 as they were', () => {
  const db = new Database(':memory:')
  runMigrations(db, 16)
  db.exec(`INSERT INTO investigations (id, title, type) VALUES (1, 'A', 'campaign');
    INSERT INTO investigators (investigation_id, player_name, character_name, sanity) VALUES (1, 'Ana', 'Harvey', 47)`)
  const before = db.prepare('SELECT * FROM investigators').get() as object
  runMigrations(db, 17)
  expect(appliedVersion(db)).toBe(17)
  expect(db.prepare('SELECT * FROM investigators').get()).toEqual({ ...before, external_id: null })
})

describe('version 18, over a full database of version 17', () => {
  let db: Database.Database
  beforeEach(() => {
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, 17)
    db.exec(`
      INSERT INTO investigations (id, title, type, notes) VALUES (1, 'Arkham', 'campaign', 'n'), (2, 'Dunwich', 'oneshot', '');
      INSERT INTO investigators (id, investigation_id, player_name, character_name) VALUES (1, 1, 'Ana', 'Walter');
      INSERT INTO assets (id, title, type) VALUES (1, 'Valsa', 'music'), (2, 'Porta', 'sfx');
      INSERT INTO playlists (id, investigation_id, name) VALUES (1, 1, 'A'), (2, 2, 'B'), (3, 1, 'C');
      INSERT INTO playlist_items (playlist_id, asset_id) VALUES (1, 1);
      INSERT INTO scenes (id, investigation_id, name) VALUES (1, 2, 'X'), (2, 1, 'Y'), (3, 1, 'Z');
      INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (2, 0, 'effect', 2);
      INSERT INTO session_logs (investigation_id, event_type) VALUES (1, 'session_start');
    `)
  })
  const rows = (table: string) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<string, unknown>[]

  it('keeps every row, in the same order, and Ao Vivo as it was', () => {
    const tables = ['investigations', 'investigators', 'assets', 'playlists', 'playlist_items', 'scenes', 'scene_steps', 'session_logs']
    const before = tables.map(rows)
    runMigrations(db)
    expect(tables.map(rows)).toMatchObject(before)
    expect(rows('investigations')[0]).toMatchObject({ era: null, default_collection_id: null, soundboard_scope: 'all', live_voice_enabled: 1, last_opened_at: null })
    expect(rows('investigators')[0]).toMatchObject({ in_session: 1 })
    expect(rows('playlists').map(({ position, show_in_live }) => [position, show_in_live])).toEqual([[0, 1], [0, 1], [1, 1]])
    expect(rows('scenes').map(({ position, show_in_live, kind }) => [position, show_in_live, kind]))
      .toEqual([[0, 1, 'sequential'], [0, 1, 'sequential'], [1, 1, 'sequential']])
    expect(db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses what the app would not know how to use', () => {
    runMigrations(db)
    for (const change of ["investigations SET soundboard_scope = 'x'", 'investigations SET live_voice_enabled = 2', 'investigators SET in_session = 2',
      'playlists SET show_in_live = 2', "scenes SET kind = 'x'", "scenes SET music_mode = 'x'", 'scenes SET mythos_level = 4']) {
      expect(() => db.exec(`UPDATE ${change}`), change).toThrow('CHECK')
    }
  })

  it('lets go of a sound, a playlist and a scene without losing the rest', () => {
    runMigrations(db)
    db.exec(`
      UPDATE scenes SET kind = 'continuous', playlist_id = 1, music_asset_id = 1 WHERE id = 3;
      INSERT INTO scene_ambience_layers (scene_id, asset_id) VALUES (3, 1);
      INSERT INTO scene_stings (scene_id, asset_id) VALUES (3, 2);
      INSERT INTO investigation_soundboard (investigation_id, asset_id) VALUES (1, 1), (1, 2);
      DELETE FROM assets WHERE id = 1;
      DELETE FROM playlists WHERE id = 1;
    `)
    expect(rows('scenes')[2]).toMatchObject({ playlist_id: null, music_asset_id: null })
    expect(rows('scene_ambience_layers')).toEqual([])
    expect(rows('scene_stings')).toMatchObject([{ asset_id: 2, volume: 0.85, enabled: 1 }])
    expect(rows('investigation_soundboard')).toMatchObject([{ asset_id: 2 }])
    db.exec('DELETE FROM investigations WHERE id = 1')
    for (const table of ['scene_stings', 'investigation_soundboard']) expect(rows(table), table).toEqual([])
  })
})

describe('version 19, over a full database of version 18', () => {
  let db: Database.Database
  beforeEach(() => {
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, 18)
    db.exec(`
      INSERT INTO investigations (id, title, type) VALUES (1, 'Arkham', 'campaign');
      INSERT INTO assets (id, title, type) VALUES (1, 'Valsa', 'music'), (2, 'Chuva', 'ambience'), (3, 'Porta', 'sfx'), (4, 'Coral', 'music');
      INSERT INTO scenes (id, investigation_id, name, kind, music_mode, music_asset_id, music_volume, mythos_level, crossfade_ms, position) VALUES
        (1, 1, 'Cais', 'continuous', 'track', 1, 0.6, 2, 4000, 0), (2, 1, 'Passos', 'sequential', 'keep', NULL, 1, NULL, 2500, 1);
      INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (2, 0, 'effect', 3);
      INSERT INTO scene_ambience_layers (scene_id, asset_id, volume, enabled, position) VALUES (1, 2, 0.4, 0, 0);
      INSERT INTO scene_stings (scene_id, asset_id, volume, position) VALUES (1, 3, 0.7, 0);
    `)
  })
  const rows = (table: string) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<string, unknown>[]

  it('keeps every scene as it was, heard at every level and without stems', () => {
    const tables = ['scenes', 'scene_steps', 'scene_ambience_layers', 'scene_stings']
    const before = tables.map(rows)
    runMigrations(db, 19)
    expect(tables.map(rows)).toMatchObject(before)
    for (const scene of rows('scenes')) expect(scene).toMatchObject({ use_music_stems: 0, replaces_mythos_layers: 0, sting_mythos_scale: 0 })
    for (const table of ['scene_ambience_layers', 'scene_stings']) expect(rows(table), table).toMatchObject([{ levels_mask: 7 }])
    expect(rows('scene_music_stems')).toEqual([])
    expect(db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a sound without a level, and the same stem twice', () => {
    runMigrations(db)
    db.exec('INSERT INTO scene_music_stems (scene_id, asset_id) VALUES (1, 1)')
    expect(rows('scene_music_stems')).toMatchObject([{ volume: 1, enabled: 1, levels_mask: 7, position: 0 }])
    for (const table of ['scene_ambience_layers', 'scene_stings', 'scene_music_stems']) {
      for (const mask of [0, 8]) expect(() => db.exec(`UPDATE ${table} SET levels_mask = ${mask}`), `${table} ${mask}`).toThrow('CHECK')
    }
    for (const column of ['use_music_stems', 'replaces_mythos_layers', 'sting_mythos_scale']) expect(() => db.exec(`UPDATE scenes SET ${column} = 2`), column).toThrow('CHECK')
    expect(() => db.exec('INSERT INTO scene_music_stems (scene_id, asset_id) VALUES (1, 1)')).toThrow('UNIQUE')
  })

  it('lets go of a stem with its sound, and of all of them with the scene', () => {
    runMigrations(db)
    db.exec('INSERT INTO scene_music_stems (scene_id, asset_id) VALUES (1, 1), (1, 4); DELETE FROM assets WHERE id = 1')
    expect(rows('scene_music_stems')).toMatchObject([{ asset_id: 4 }])
    db.exec('DELETE FROM scenes WHERE id = 1')
    expect(rows('scene_music_stems')).toEqual([])
    expect(rows('scenes')).toHaveLength(1)
  })
})

it('gives every playlist of version 20 a transition of 3 s, and refuses one out of range', () => {
  const db = new Database(':memory:')
  runMigrations(db, 20)
  db.exec("INSERT INTO investigations (id, title, type) VALUES (1, 'Arkham', 'campaign'); INSERT INTO playlists (id, investigation_id, name) VALUES (1, 1, 'A')")
  const before = db.prepare('SELECT * FROM playlists').get() as object
  runMigrations(db, 21)
  expect(appliedVersion(db)).toBe(21)
  expect(db.prepare('SELECT * FROM playlists').get()).toEqual({ ...before, crossfade_ms: 3000 })
  for (const value of [-1, 10_001]) expect(() => db.exec(`UPDATE playlists SET crossfade_ms = ${value}`)).toThrow('CHECK')
})

it('gives a slot back when its sound is removed, and drops the credit with it', () => {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.exec(`
    INSERT INTO assets (id, title, type) VALUES (7, 'Drone', 'ambience');
    INSERT INTO asset_credits VALUES (7, 'Noite', 'CC0', 'https://a.b', 'Ana');
    INSERT INTO native_sound_configs (slot_id, mode, custom_asset_id, volume) VALUES ('mythos.level2_drone', 'custom', 7, 0.5);
    DELETE FROM assets WHERE id = 7;
  `)
  expect(db.prepare('SELECT custom_asset_id, volume FROM native_sound_configs').all()).toEqual([{ custom_asset_id: null, volume: 0.5 }])
  expect(db.prepare('SELECT * FROM asset_credits').all()).toEqual([])
  expect(() => db.exec("INSERT INTO native_sound_configs (slot_id, custom_asset_id, volume) VALUES ('x', 99, 1)")).toThrow('FOREIGN KEY')
  expect(() => db.exec("INSERT INTO native_sound_configs (slot_id, mode, volume) VALUES ('x', 'other', 1)")).toThrow('CHECK')
})

it('ends with the same tables as a new database, from any old version', () => {
  const tables = (db: Database.Database) =>
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").pluck().all() as string[])
      .map((name) => [name, db.pragma(`table_info(${name})`), db.pragma(`foreign_key_list(${name})`)])
  const fresh = new Database(':memory:')
  runMigrations(fresh)
  for (let version = 0; version < LATEST_VERSION; version++) {
    const db = new Database(':memory:')
    runMigrations(db, version)
    expect(appliedVersion(db)).toBe(version)
    runMigrations(db)
    expect(tables(db), `from version ${version}`).toEqual(tables(fresh))
  }
})

it('version 20 adds the room, the old machine and the radio, all off, and refuses a value out of range', () => {
  const db = new Database(':memory:')
  runMigrations(db, 19)
  db.exec(`
    INSERT INTO assets (id, title, type, filter_type) VALUES (1, 'Valsa', 'music', 'bandpass');
    INSERT INTO voice_presets (id, name, pitch_semitones, formant_shift, distortion_drive, bubble_rate, bubble_depth, echo_delay_ms, echo_feedback,
      stereo_spread, reverb_mix, eq_low_db, eq_mid_db, eq_high_db, target_lufs, output_gain, quick_knobs)
      VALUES (1, 'Coisa', -7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -18, 1, '[]');
  `)
  runMigrations(db, 20)
  expect(db.prepare('SELECT filter_type, room_mix, vintage FROM assets').get()).toEqual({ filter_type: 'bandpass', room_mix: 0, vintage: 0 })
  expect(db.prepare('SELECT pitch_semitones, radio_mix FROM voice_presets').get()).toEqual({ pitch_semitones: -7, radio_mix: 0 })
  for (const change of ['assets SET room_mix = 1.1', 'assets SET vintage = -0.1', 'voice_presets SET radio_mix = 2']) {
    expect(() => db.exec(`UPDATE ${change}`), change).toThrow('CHECK')
  }
})

it('leaves a database of a newer version of the app as it is', () => {
  const db = createOldDatabase()
  runMigrations(db)
  db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(LATEST_VERSION + 1)
  runMigrations(db)
  expect(appliedVersion(db)).toBe(LATEST_VERSION + 1)
  expect(db.prepare('SELECT COUNT(*) FROM investigations').pluck().get()).toBe(2)
})

it('deletes everything that belongs to an investigation, and nothing else', () => {
  const db = createOldDatabase()
  runMigrations(db)
  db.pragma('foreign_keys = ON')
  for (const id of [1, 2]) {
    db.exec(`
      INSERT INTO investigators (investigation_id, player_name, character_name) VALUES (${id}, 'J', 'P');
      INSERT INTO playlists (id, investigation_id, name) VALUES (${id}, ${id}, 'L');
      INSERT INTO playlist_items (playlist_id, asset_id) VALUES (${id}, 7);
      INSERT INTO session_logs (investigation_id, event_type) VALUES (${id}, 'session_start');
    `)
  }
  db.exec('DELETE FROM investigations WHERE id = 1')
  for (const table of ['investigators', 'playlists', 'playlist_items', 'session_logs', 'assets']) {
    expect(db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get(), table).toBe(1)
  }
})

describe('version 22, over a full database of version 21', () => {
  const open = () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, 21)
    db.exec(`
      INSERT INTO investigations (id, title, type, notes, soundboard_scope) VALUES (1, 'Arkham', 'campaign', 'n', 'curated'), (2, 'Dunwich', 'oneshot', '', 'all');
      INSERT INTO assets (id, title, type) VALUES (1, 'Corrida', 'music');
      INSERT INTO playlists (id, investigation_id, name) VALUES (1, 1, 'Noite');
    `)
    return db
  }
  const investigations = (db: Database.Database) => db.prepare('SELECT * FROM investigations ORDER BY id').all() as Record<string, unknown>[]

  it('keeps every investigation, with a chase that changes no music', () => {
    const db = open()
    const before = investigations(db)
    runMigrations(db)
    expect(investigations(db)).toEqual(before.map((row) => ({
      ...row, chase_style: 'foot', chase_music_mode: 'keep', chase_playlist_id: null, chase_music_asset_id: null
    })))
  })

  it('refuses what the app would not know how to use, and lets go of what is deleted', () => {
    const db = open()
    runMigrations(db)
    expect(() => db.exec("UPDATE investigations SET chase_style = 'x'")).toThrow('CHECK')
    expect(() => db.exec("UPDATE investigations SET chase_music_mode = 'x'")).toThrow('CHECK')
    expect(() => db.exec('UPDATE investigations SET chase_playlist_id = 9')).toThrow('FOREIGN KEY')
    db.exec("UPDATE investigations SET chase_style = 'cosmic', chase_music_mode = 'track', chase_playlist_id = 1, chase_music_asset_id = 1 WHERE id = 1")
    db.exec('DELETE FROM playlists; DELETE FROM assets')
    expect(investigations(db)[0]).toMatchObject({ chase_style: 'cosmic', chase_music_mode: 'track', chase_playlist_id: null, chase_music_asset_id: null })
    expect(db.pragma('foreign_key_check')).toEqual([])
  })
})

describe('version 24, over a full database of version 23', () => {
  const open = () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, 23)
    db.exec(`
      INSERT INTO investigations (id, title, type) VALUES (1, 'Arkham', 'campaign');
      INSERT INTO assets (id, title, type, pan, room_mix, first_sound_ms) VALUES (1, 'Passos', 'sfx', -0.5, 0.3, 40), (2, 'Chuva', 'ambience', 0, 0, NULL);
      INSERT INTO bout_effect_configs (kind, level, cutoff_hz, distortion, min_interval_s, max_interval_s) VALUES ('phobia', 0.3, 900, 0, 10, 20);
      INSERT INTO scenes (id, investigation_id, name, kind) VALUES (1, 1, 'Cais', 'continuous');
      INSERT INTO scene_stings (scene_id, asset_id, volume) VALUES (1, 1, 0.7);
    `)
    return db
  }
  const rows = (db: Database.Database, table: string) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<string, unknown>[]

  it('leaves every sound and scene where it was, and lets each bout choose its way', () => {
    const db = open()
    const before = ['assets', 'bout_effect_configs', 'scenes', 'scene_stings'].map((table) => rows(db, table))
    runMigrations(db)
    const added = [{ spatial_path: 'off', spatial_depth: 0.7, spatial_speed: 1 }, { spatial_path: 'auto', rhythm: null, first_wait_s: null }, { spatial_stings: 0 }, {}]
    expect(['assets', 'bout_effect_configs', 'scenes', 'scene_stings'].map((table) => rows(db, table)))
      .toEqual(before.map((list, i) => list.map((row) => ({ ...row, ...added[i] }))))
    expect(db.pragma('foreign_key_check')).toEqual([])
  })

  it('takes every way that the app knows, and nothing else', () => {
    const db = open()
    runMigrations(db)
    for (const path of SPATIAL_PATHS) db.prepare('UPDATE assets SET spatial_path = ?').run(path)
    for (const path of BOUT_SPATIAL_PATHS) db.prepare('UPDATE bout_effect_configs SET spatial_path = ?').run(path)
    for (const change of [
      "assets SET spatial_path = 'auto'", 'assets SET spatial_depth = 1.1', 'assets SET spatial_speed = 0.1', 'assets SET spatial_speed = 3.1',
      "bout_effect_configs SET spatial_path = 'x'", 'scenes SET spatial_stings = 2'
    ]) expect(() => db.exec(`UPDATE ${change}`), change).toThrow('CHECK')
  })
})

it('version 25 keeps every step of the scenes, and takes the new ones', () => {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, 24)
  db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'Arkham', 'campaign');
    INSERT INTO assets (id, title, type) VALUES (1, 'Porta', 'sfx');
    INSERT INTO scenes (id, investigation_id, name, kind) VALUES (1, 1, 'Porta', 'sequential'), (2, 1, 'Cais', 'continuous');
    INSERT INTO scene_steps (id, scene_id, position, delay_ms, kind, asset_id, level) VALUES (4, 1, 0, 0, 'effect', 1, NULL), (7, 1, 1, 500, 'level', NULL, 3);
  `)
  const steps = () => db.prepare('SELECT * FROM scene_steps ORDER BY id').all() as object[]
  const before = steps()
  runMigrations(db)
  expect(steps()).toEqual(before.map((step) => ({ ...step, target_scene_id: null })))
  db.exec("INSERT INTO scene_steps (scene_id, position, kind, target_scene_id) VALUES (1, 2, 'atmosphere', 2), (1, 3, 'cue', NULL)")
  for (const values of ["'atmosphere', NULL", "'cue', 2", "'x', NULL"]) {
    expect(() => db.exec(`INSERT INTO scene_steps (scene_id, position, kind, target_scene_id) VALUES (1, 9, ${values})`), values).toThrow('CHECK')
  }
  db.exec('DELETE FROM scenes WHERE id = 2; DELETE FROM assets')
  expect(steps()).toMatchObject([{ kind: 'level' }, { kind: 'cue' }])
  expect(db.pragma('foreign_key_check')).toEqual([])
})

it('version 26 keeps the bouts and the stings, which may play at any moment', () => {
  const db = new Database(':memory:')
  runMigrations(db, 25)
  db.exec(`
    INSERT INTO assets (id, title, type) VALUES (1, 'Queda', 'sfx');
    INSERT INTO psychological_stingers (id, pool_id, asset_id, enabled, volume) VALUES (3, 'faint', 1, 0, 0.5);
    INSERT INTO bout_effect_configs (kind, level, cutoff_hz, distortion, min_interval_s, max_interval_s) VALUES ('faint', 0.3, 900, 0, 10, 20);
  `)
  runMigrations(db)
  expect(db.prepare('SELECT * FROM psychological_stingers').get()).toMatchObject({ id: 3, enabled: 0, volume: 0.5, moment: 'any' })
  // Null is the default of the kind
  expect(db.prepare('SELECT * FROM bout_effect_configs').get()).toMatchObject({ level: 0.3, min_interval_s: 10, rhythm: null, first_wait_s: null })
  for (const change of ["psychological_stingers SET moment = 'x'", "bout_effect_configs SET rhythm = 'x'", 'bout_effect_configs SET first_wait_s = 0']) {
    expect(() => db.exec(`UPDATE ${change}`), change).toThrow('CHECK')
  }
})

it('version 27 finds everyone well, and refuses what is not a state', () => {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, 26)
  db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'Arkham', 'campaign');
    INSERT INTO investigators (id, investigation_id, character_name, player_name, sanity) VALUES (1, 1, 'Harvey Walters', 'Ana', 60);
  `)
  runMigrations(db)
  expect(db.prepare('SELECT vital, held_rounds FROM investigators').get()).toEqual({ vital: 'well', held_rounds: 0 })
  db.exec("UPDATE investigators SET vital = 'dying', held_rounds = 2")
  expect(() => db.exec("UPDATE investigators SET vital = 'ghost'")).toThrow(/CHECK/)
  expect(() => db.exec('UPDATE investigators SET held_rounds = -1')).toThrow(/CHECK/)
})

it('version 28 has a list of musics for each bout, which lose a file with the library', () => {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.exec(`
    INSERT INTO assets (id, title, type) VALUES (1, 'Valsa', 'music');
    INSERT INTO bout_music (kind, asset_id) VALUES ('amnesia', 1), ('mania', 1);
  `)
  expect(db.prepare('SELECT kind, enabled, volume FROM bout_music').all()).toEqual([{ kind: 'amnesia', enabled: 1, volume: 1 }, { kind: 'mania', enabled: 1, volume: 1 }])
  expect(() => db.exec("INSERT INTO bout_music (kind, asset_id) VALUES ('mania', 1)")).toThrow(/UNIQUE/)
  for (const change of ['enabled = 2', 'volume = 2.1']) expect(() => db.exec(`UPDATE bout_music SET ${change}`), change).toThrow(/CHECK/)
  db.exec('DELETE FROM assets')
  expect(db.prepare('SELECT COUNT(*) FROM bout_music').pluck().get()).toBe(0)
})
