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
  )`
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
