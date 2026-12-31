import Database from 'better-sqlite3'

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS investigations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('oneshot', 'campaign')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    archived INTEGER NOT NULL DEFAULT 0
  )`,

  `CREATE TABLE IF NOT EXISTS investigators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investigation_id INTEGER NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    player_name TEXT NOT NULL,
    character_name TEXT NOT NULL,
    sanity INTEGER NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'alive' CHECK(status IN ('alive', 'dead', 'insane'))
  )`,

  `CREATE TABLE IF NOT EXISTS assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    file_path TEXT,
    spotify_uri TEXT,
    type TEXT NOT NULL CHECK(type IN ('music', 'ambience', 'sfx', 'voice')),
    volume REAL NOT NULL DEFAULT 1.0,
    start_ms INTEGER NOT NULL DEFAULT 0,
    end_ms INTEGER,
    bpm REAL,
    key TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investigation_id INTEGER NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'loop' CHECK(mode IN ('loop', 'oneshot'))
  )`,

  `CREATE TABLE IF NOT EXISTS playlist_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0
  )`,

  `CREATE TABLE IF NOT EXISTS session_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investigation_id INTEGER NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    event_type TEXT NOT NULL,
    payload_json TEXT
  )`,

  `ALTER TABLE investigations ADD COLUMN notes TEXT NOT NULL DEFAULT ''`,

  `CREATE TABLE asset_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    UNIQUE(asset_id, tag)
  )`,

  // Test builds of the opening shipped settings as version 7, so their databases skipped asset_tags.
  `CREATE TABLE IF NOT EXISTS asset_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    UNIQUE(asset_id, tag)
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,

  // The mind of each investigator. `phase_json` is a MindPhase (src/shared/types/sanity.types.ts).
  // The old rows do not say which kind of insanity; a temporary one only lasts hours.
  `ALTER TABLE investigators ADD COLUMN mythos INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE investigators ADD COLUMN day_start INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE investigators ADD COLUMN day_loss INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE investigators ADD COLUMN phase_json TEXT NOT NULL DEFAULT '{"name":"sane"}';
  UPDATE investigators SET sanity = MIN(MAX(sanity, 0), 99);
  UPDATE investigators SET
    day_start = sanity,
    phase_json = CASE
      WHEN sanity = 0 THEN '{"name":"permanent"}'
      WHEN status = 'insane' THEN '{"name":"latent","insanity":{"type":"indefinite"}}'
      ELSE phase_json
    END,
    status = CASE WHEN sanity = 0 AND status = 'alive' THEN 'insane' ELSE status END`,

  // A step without its sound means nothing, so it leaves with the asset.
  `CREATE TABLE scenes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investigation_id INTEGER NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    name TEXT NOT NULL
  );
  CREATE TABLE scene_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scene_id INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    delay_ms INTEGER NOT NULL DEFAULT 0 CHECK(delay_ms >= 0),
    kind TEXT NOT NULL
      CHECK(kind IN ('effect', 'loop_start', 'loop_stop', 'stop_all', 'vacuum_on', 'vacuum_off', 'level')),
    asset_id INTEGER REFERENCES assets(id) ON DELETE CASCADE,
    level INTEGER CHECK(level BETWEEN 1 AND 3),
    CHECK((kind IN ('effect', 'loop_start', 'loop_stop')) = (asset_id IS NOT NULL)),
    CHECK((kind = 'level') = (level IS NOT NULL))
  )`,

  // Only what the Keeper changed: a slot without a row uses its defaults (src/shared/native-sounds.ts).
  // A row in 'custom' whose asset was removed counts as 'synthetic'.
  `CREATE TABLE native_sound_configs (
    slot_id TEXT PRIMARY KEY,
    mode TEXT NOT NULL DEFAULT 'synthetic' CHECK(mode IN ('synthetic', 'custom')),
    custom_asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
    volume REAL NOT NULL,
    dsp_params_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1))
  )`,

  // Who made an imported sound, and under which license. Most assets have none.
  `CREATE TABLE asset_credits (
    asset_id INTEGER PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    pack_name TEXT NOT NULL,
    license TEXT NOT NULL,
    source_url TEXT NOT NULL,
    author TEXT NOT NULL
  )`,

  // Only the voices that the Keeper created. The four native ones stay in the code
  // (src/audio/voice-presets.ts), so that a new version of the app can tune them.
  `CREATE TABLE voice_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0 CHECK(is_builtin IN (0, 1)),
    pitch_semitones REAL NOT NULL,
    formant_shift REAL NOT NULL,
    bubble_rate REAL NOT NULL,
    bubble_depth REAL NOT NULL,
    distortion_drive REAL NOT NULL,
    echo_delay_ms REAL NOT NULL,
    echo_feedback REAL NOT NULL,
    stereo_spread REAL NOT NULL,
    reverb_mix REAL NOT NULL,
    eq_low_db REAL NOT NULL,
    eq_mid_db REAL NOT NULL,
    eq_high_db REAL NOT NULL,
    target_lufs REAL NOT NULL,
    output_gain REAL NOT NULL,
    quick_knobs TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  // The size recognizes a file that was moved. It is unknown until the file is checked for the first time.
  `ALTER TABLE assets ADD COLUMN missing_flag INTEGER NOT NULL DEFAULT 0 CHECK(missing_flag IN (0, 1));
  ALTER TABLE assets ADD COLUMN file_size INTEGER`,

  // Sounds of the app apart from the library, covers, what is done to a sound while it plays
  // (src/shared/asset-sound.ts) and the psychological effects (src/shared/psychological.ts).
  // The updates come last: the settings saved with the old mix would keep it, and level 1 was turned on by packs.
  `ALTER TABLE assets ADD COLUMN is_native_only INTEGER NOT NULL DEFAULT 0 CHECK(is_native_only IN (0, 1));
  ALTER TABLE assets ADD COLUMN cover_file TEXT;
  ALTER TABLE assets ADD COLUMN cover_source TEXT CHECK(cover_source IN ('embedded', 'folder', 'web', 'upload', 'none', 'removed'));
  ALTER TABLE assets ADD COLUMN cover_credit_json TEXT;
  ALTER TABLE assets ADD COLUMN fade_in_ms INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE assets ADD COLUMN fade_out_ms INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE assets ADD COLUMN pitch_semitones REAL NOT NULL DEFAULT 0;
  ALTER TABLE assets ADD COLUMN filter_type TEXT NOT NULL DEFAULT 'off' CHECK(filter_type IN ('off', 'lowpass', 'bandpass', 'highpass'));
  ALTER TABLE assets ADD COLUMN filter_hz REAL NOT NULL DEFAULT 1000;
  ALTER TABLE assets ADD COLUMN pan REAL NOT NULL DEFAULT 0;
  ALTER TABLE assets ADD COLUMN pitch_jitter_cents REAL NOT NULL DEFAULT 0;
  ALTER TABLE assets ADD COLUMN volume_jitter_db REAL NOT NULL DEFAULT 0;
  ALTER TABLE assets ADD COLUMN retrigger_mode TEXT NOT NULL DEFAULT 'overlap' CHECK(retrigger_mode IN ('overlap', 'restart', 'toggle'));
  ALTER TABLE assets ADD COLUMN duck_ambient INTEGER NOT NULL DEFAULT 1 CHECK(duck_ambient IN (0, 1));

  CREATE TABLE psychological_stingers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pool_id TEXT NOT NULL,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
    volume REAL NOT NULL DEFAULT 1,
    UNIQUE(pool_id, asset_id)
  );
  CREATE TABLE bout_effect_configs (
    kind TEXT PRIMARY KEY,
    level REAL NOT NULL,
    cutoff_hz REAL NOT NULL,
    distortion REAL NOT NULL,
    min_interval_s REAL NOT NULL,
    max_interval_s REAL NOT NULL
  );

  UPDATE assets SET is_native_only = 1
    WHERE (id IN (SELECT asset_id FROM asset_credits)
        OR (id IN (SELECT custom_asset_id FROM native_sound_configs WHERE custom_asset_id IS NOT NULL)
          AND id NOT IN (SELECT asset_id FROM asset_tags)))
      AND id NOT IN (SELECT asset_id FROM playlist_items)
      AND id NOT IN (SELECT asset_id FROM scene_steps WHERE asset_id IS NOT NULL);
  UPDATE native_sound_configs SET enabled = 0
    WHERE slot_id = 'mythos.level1_bed' AND enabled = 1 AND volume >= 0.9
      AND custom_asset_id IN (SELECT asset_id FROM asset_credits);
  UPDATE native_sound_configs SET volume = volume * 0.65
    WHERE slot_id IN ('push.success_chord', 'push.fail_impact') AND volume >= 0.9;
  UPDATE native_sound_configs SET dsp_params_json = json_set(dsp_params_json, '$.start_volume', 0.7, '$.rise_seconds', 13)
    WHERE slot_id = 'push.tension_loop' AND json_valid(dsp_params_json)
      AND json_extract(dsp_params_json, '$.start_volume') = 0.35 AND json_extract(dsp_params_json, '$.rise_seconds') = 25`,

  // The card of each sound (src/shared/asset-metadata.ts), what was measured in its file, the collections,
  // and how to play each voice. A constraint only guards what the app decides by: the lists that only label may grow.
  `ALTER TABLE assets ADD COLUMN original_filename TEXT;
  ALTER TABLE assets ADD COLUMN duration_ms INTEGER;
  ALTER TABLE assets ADD COLUMN measured_lufs REAL;
  ALTER TABLE assets ADD COLUMN peak_db REAL;
  ALTER TABLE assets ADD COLUMN created_at TEXT;
  ALTER TABLE assets ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0, 1));
  ALTER TABLE assets ADD COLUMN keeper_notes TEXT NOT NULL DEFAULT '';
  ALTER TABLE assets ADD COLUMN era TEXT;
  ALTER TABLE assets ADD COLUMN intensity INTEGER CHECK(intensity IN (1, 2, 3));
  ALTER TABLE assets ADD COLUMN artist TEXT;
  ALTER TABLE assets ADD COLUMN album TEXT;
  ALTER TABLE assets ADD COLUMN mythos_affinity TEXT CHECK(mythos_affinity IN ('level1', 'level2', 'level3', 'refuge'));
  ALTER TABLE assets ADD COLUMN mood TEXT;
  ALTER TABLE assets ADD COLUMN instrumentation TEXT;
  ALTER TABLE assets ADD COLUMN time_signature TEXT;
  ALTER TABLE assets ADD COLUMN intro_end_ms INTEGER;
  ALTER TABLE assets ADD COLUMN space_kind TEXT;
  ALTER TABLE assets ADD COLUMN weather_time TEXT;
  ALTER TABLE assets ADD COLUMN layer_role TEXT CHECK(layer_role IN ('bed', 'texture'));
  ALTER TABLE assets ADD COLUMN sfx_category TEXT;
  ALTER TABLE assets ADD COLUMN color_accent TEXT NOT NULL DEFAULT 'default';
  ALTER TABLE assets ADD COLUMN character_name TEXT;
  ALTER TABLE assets ADD COLUMN transcript_cue TEXT;
  ALTER TABLE assets ADD COLUMN delivery_style TEXT;
  ALTER TABLE assets ADD COLUMN linked_voice_preset_id INTEGER REFERENCES voice_presets(id) ON DELETE SET NULL;
  ALTER TABLE assets ADD COLUMN pan_jitter REAL NOT NULL DEFAULT 0;

  CREATE TABLE collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    investigation_id INTEGER REFERENCES investigations(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE collection_assets (
    collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    PRIMARY KEY (collection_id, asset_id)
  );
  CREATE INDEX collection_assets_by_asset ON collection_assets (asset_id);

  ALTER TABLE voice_presets ADD COLUMN npc_role TEXT NOT NULL DEFAULT '';
  ALTER TABLE voice_presets ADD COLUMN campaign_hint TEXT NOT NULL DEFAULT '';
  ALTER TABLE voice_presets ADD COLUMN acting_notes TEXT NOT NULL DEFAULT ''`,

  // Who the investigator is in the virtual tabletop: its name there can change
  `ALTER TABLE investigators ADD COLUMN external_id TEXT;
  CREATE INDEX investigators_by_external_id ON investigators (investigation_id, external_id)`,

  // What Preparo sends to Ao Vivo, and the scenes that hold an atmosphere. The defaults keep an old investigation as it was.
  `ALTER TABLE investigations ADD COLUMN era TEXT;
  ALTER TABLE investigations ADD COLUMN default_collection_id INTEGER REFERENCES collections(id) ON DELETE SET NULL;
  ALTER TABLE investigations ADD COLUMN soundboard_scope TEXT NOT NULL DEFAULT 'all' CHECK(soundboard_scope IN ('curated', 'collection', 'all'));
  ALTER TABLE investigations ADD COLUMN live_voice_enabled INTEGER NOT NULL DEFAULT 1 CHECK(live_voice_enabled IN (0, 1));
  ALTER TABLE investigations ADD COLUMN last_opened_at TEXT;
  ALTER TABLE investigators ADD COLUMN in_session INTEGER NOT NULL DEFAULT 1 CHECK(in_session IN (0, 1));
  ALTER TABLE playlists ADD COLUMN show_in_live INTEGER NOT NULL DEFAULT 1 CHECK(show_in_live IN (0, 1));
  ALTER TABLE playlists ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

  ALTER TABLE scenes ADD COLUMN kind TEXT NOT NULL DEFAULT 'sequential' CHECK(kind IN ('sequential', 'continuous'));
  ALTER TABLE scenes ADD COLUMN show_in_live INTEGER NOT NULL DEFAULT 1 CHECK(show_in_live IN (0, 1));
  ALTER TABLE scenes ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE scenes ADD COLUMN notes TEXT NOT NULL DEFAULT '';
  ALTER TABLE scenes ADD COLUMN music_mode TEXT NOT NULL DEFAULT 'keep' CHECK(music_mode IN ('playlist', 'track', 'keep', 'silence'));
  ALTER TABLE scenes ADD COLUMN playlist_id INTEGER REFERENCES playlists(id) ON DELETE SET NULL;
  ALTER TABLE scenes ADD COLUMN music_asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL;
  ALTER TABLE scenes ADD COLUMN music_volume REAL NOT NULL DEFAULT 1.0;
  ALTER TABLE scenes ADD COLUMN mythos_level INTEGER CHECK(mythos_level BETWEEN 1 AND 3);
  ALTER TABLE scenes ADD COLUMN sting_min_interval_s REAL NOT NULL DEFAULT 20;
  ALTER TABLE scenes ADD COLUMN sting_max_interval_s REAL NOT NULL DEFAULT 50;
  ALTER TABLE scenes ADD COLUMN crossfade_ms INTEGER NOT NULL DEFAULT 2500;

  UPDATE playlists SET position = (SELECT COUNT(*) FROM playlists o WHERE o.investigation_id = playlists.investigation_id AND o.id < playlists.id);
  UPDATE scenes SET position = (SELECT COUNT(*) FROM scenes o WHERE o.investigation_id = scenes.investigation_id AND o.id < scenes.id);

  CREATE TABLE investigation_soundboard (
    investigation_id INTEGER NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (investigation_id, asset_id)
  );
  CREATE INDEX investigation_soundboard_by_asset ON investigation_soundboard (asset_id);
  CREATE TABLE investigation_voices (
    investigation_id INTEGER NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    voice_preset_id INTEGER NOT NULL REFERENCES voice_presets(id) ON DELETE CASCADE,
    PRIMARY KEY (investigation_id, voice_preset_id)
  );
  CREATE TABLE scene_ambience_layers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scene_id INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    volume REAL NOT NULL DEFAULT 0.8,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
    position INTEGER NOT NULL DEFAULT 0,
    UNIQUE(scene_id, asset_id)
  );
  CREATE INDEX scene_ambience_layers_by_asset ON scene_ambience_layers (asset_id);
  CREATE TABLE scene_stings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scene_id INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    volume REAL NOT NULL DEFAULT 0.85,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
    position INTEGER NOT NULL DEFAULT 0,
    UNIQUE(scene_id, asset_id)
  );
  CREATE INDEX scene_stings_by_asset ON scene_stings (asset_id)`,

  // Continuous scenes that follow the Mythos Meter. A mask has a bit for each level, and 7 is all of them, as it was before.
  `ALTER TABLE scene_ambience_layers ADD COLUMN levels_mask INTEGER NOT NULL DEFAULT 7 CHECK(levels_mask BETWEEN 1 AND 7);
  ALTER TABLE scene_stings ADD COLUMN levels_mask INTEGER NOT NULL DEFAULT 7 CHECK(levels_mask BETWEEN 1 AND 7);
  ALTER TABLE scenes ADD COLUMN use_music_stems INTEGER NOT NULL DEFAULT 0 CHECK(use_music_stems IN (0, 1));
  ALTER TABLE scenes ADD COLUMN replaces_mythos_layers INTEGER NOT NULL DEFAULT 0 CHECK(replaces_mythos_layers IN (0, 1));
  ALTER TABLE scenes ADD COLUMN sting_mythos_scale INTEGER NOT NULL DEFAULT 0 CHECK(sting_mythos_scale IN (0, 1));

  CREATE TABLE scene_music_stems (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scene_id INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    volume REAL NOT NULL DEFAULT 1.0,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
    levels_mask INTEGER NOT NULL DEFAULT 7 CHECK(levels_mask BETWEEN 1 AND 7),
    position INTEGER NOT NULL DEFAULT 0,
    UNIQUE(scene_id, asset_id)
  );
  CREATE INDEX scene_music_stems_by_asset ON scene_music_stems (asset_id)`,

  // Version 20: the room and the old machine of each sound, and the radio of the voices of the Keeper
  `
  ALTER TABLE assets ADD COLUMN room_mix REAL NOT NULL DEFAULT 0 CHECK (room_mix BETWEEN 0 AND 1);
  ALTER TABLE assets ADD COLUMN vintage REAL NOT NULL DEFAULT 0 CHECK (vintage BETWEEN 0 AND 1);
  ALTER TABLE voice_presets ADD COLUMN radio_mix REAL NOT NULL DEFAULT 0 CHECK (radio_mix BETWEEN 0 AND 1);
  `,

  // Version 21: how long two tracks of a playlist overlap. 0 is a dry cut.
  `ALTER TABLE playlists ADD COLUMN crossfade_ms INTEGER NOT NULL DEFAULT 3000 CHECK(crossfade_ms BETWEEN 0 AND 10000)`,

  // Version 22: the chase of each investigation: where it happens, and what its music does
  `ALTER TABLE investigations ADD COLUMN chase_style TEXT NOT NULL DEFAULT 'foot' CHECK(chase_style IN ('foot', 'vehicle', 'underground', 'cosmic'));
  ALTER TABLE investigations ADD COLUMN chase_music_mode TEXT NOT NULL DEFAULT 'keep' CHECK(chase_music_mode IN ('keep', 'playlist', 'track'));
  ALTER TABLE investigations ADD COLUMN chase_playlist_id INTEGER REFERENCES playlists(id) ON DELETE SET NULL;
  ALTER TABLE investigations ADD COLUMN chase_music_asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL`,

  // Version 23: where the silence at the beginning of a sound ends, for its bars to be counted from there
  'ALTER TABLE assets ADD COLUMN first_sound_ms INTEGER CHECK(first_sound_ms >= 0)',

  // Version 24: how a sound moves around who listens. Everything stays where it was, but the stings of the bouts, which take the way of each bout
  `ALTER TABLE assets ADD COLUMN spatial_path TEXT NOT NULL DEFAULT 'off'
    CHECK(spatial_path IN ('off', 'pass_behind', 'orbit', 'stalk_nape', 'retreat', 'overhead', 'corners'));
  ALTER TABLE assets ADD COLUMN spatial_depth REAL NOT NULL DEFAULT 0.7 CHECK(spatial_depth BETWEEN 0 AND 1);
  ALTER TABLE assets ADD COLUMN spatial_speed REAL NOT NULL DEFAULT 1.0 CHECK(spatial_speed BETWEEN 0.2 AND 3.0);
  ALTER TABLE bout_effect_configs ADD COLUMN spatial_path TEXT NOT NULL DEFAULT 'auto'
    CHECK(spatial_path IN ('auto', 'off', 'pass_behind', 'orbit', 'stalk_nape', 'retreat', 'overhead', 'corners'));
  ALTER TABLE scenes ADD COLUMN spatial_stings INTEGER NOT NULL DEFAULT 0 CHECK(spatial_stings IN (0, 1))`,

  // Version 25: the steps that wait for the GO of the Keeper, and the ones that go to a continuous scene. SQLite cannot change a CHECK in place.
  `CREATE TABLE scene_steps_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scene_id INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    delay_ms INTEGER NOT NULL DEFAULT 0 CHECK(delay_ms >= 0),
    kind TEXT NOT NULL
      CHECK(kind IN ('effect', 'loop_start', 'loop_stop', 'stop_all', 'vacuum_on', 'vacuum_off', 'level', 'atmosphere', 'cue')),
    asset_id INTEGER REFERENCES assets(id) ON DELETE CASCADE,
    level INTEGER CHECK(level BETWEEN 1 AND 3),
    target_scene_id INTEGER REFERENCES scenes(id) ON DELETE CASCADE,
    CHECK((kind IN ('effect', 'loop_start', 'loop_stop')) = (asset_id IS NOT NULL)),
    CHECK((kind = 'level') = (level IS NOT NULL)),
    CHECK((kind = 'atmosphere') = (target_scene_id IS NOT NULL))
  );
  INSERT INTO scene_steps_new (id, scene_id, position, delay_ms, kind, asset_id, level)
    SELECT id, scene_id, position, delay_ms, kind, asset_id, level FROM scene_steps;
  DROP TABLE scene_steps;
  ALTER TABLE scene_steps_new RENAME TO scene_steps`,

  // Version 26: each bout has a shape in time. A bout that the Keeper had changed takes the first wait and the rhythm of its kind: null is the default
  `ALTER TABLE bout_effect_configs ADD COLUMN rhythm TEXT CHECK(rhythm IN ('steady', 'rising', 'fading'));
  ALTER TABLE bout_effect_configs ADD COLUMN first_wait_s REAL CHECK(first_wait_s BETWEEN 1 AND 60);
  ALTER TABLE psychological_stingers ADD COLUMN moment TEXT NOT NULL DEFAULT 'any' CHECK(moment IN ('any', 'opening', 'after'))`,

  // Version 27: who is dying, and the CON rolls that kept them alive (src/shared/types/vital.types.ts)
  `ALTER TABLE investigators ADD COLUMN vital TEXT NOT NULL DEFAULT 'well' CHECK(vital IN ('well', 'dying', 'stable'));
  ALTER TABLE investigators ADD COLUMN held_rounds INTEGER NOT NULL DEFAULT 0 CHECK(held_rounds BETWEEN 0 AND 99)`,

  // Version 28: the musics of each bout, which take the place of the soundtrack while it lasts
  `CREATE TABLE bout_music (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
    volume REAL NOT NULL DEFAULT 1 CHECK(volume BETWEEN 0 AND 2),
    UNIQUE(kind, asset_id)
  );
  CREATE INDEX idx_bout_music_asset ON bout_music(asset_id)`
]

export const LATEST_VERSION = MIGRATIONS.length - 1

/** The last migration applied, or null in a new database. */
export function appliedVersion(db: Database.Database): number | null {
  const isTracked = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '_migrations'").get()
  if (!isTracked) return null
  return db.prepare('SELECT MAX(version) FROM _migrations').pluck().get() as number | null
}

export function runMigrations(db: Database.Database, until = LATEST_VERSION): void {
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version INTEGER NOT NULL UNIQUE,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`)

  // One transaction per version: a failure never leaves a change without its record.
  const apply = db.transaction((version: number) => {
    db.exec(MIGRATIONS[version])
    db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(version)
  })
  for (let i = (appliedVersion(db) ?? -1) + 1; i <= until; i++) apply(i)
}
