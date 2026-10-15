/**
 * An upgrade from the folder of version 0.0.0, with the real start of the app.
 * The folder of the applications is a temporary one: the user's is never read.
 */
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import Database from 'better-sqlite3'
import { runMigrations } from '../dist-electron/electron/services/db/migrations/index.js'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

let dir, vite, app
before(async () => {
  dir = realpathSync.native(createDataDir())
  vite = await startVite()
})
// Each test opens its own app: one that failed must not leave it running
afterEach(async () => {
  await app?.kill()
  app = null
})
after(async () => {
  await vite?.close()
  await removeDir(dir)
})

/** A folder of applications as version 0.0.0 left it, with its last changes only in the write-ahead log. */
function createComputer(name) {
  const appData = join(dir, name)
  const legacy = join(appData, 'tenebrisona-app')
  const data = join(appData, 'Tenebrisona')
  mkdirSync(join(legacy, 'downloads'), { recursive: true })
  const sound = join(legacy, 'downloads', 'Órgão da igreja.wav')
  writeTone(sound, { seconds: 1 })

  const live = join(appData, 'live.db')
  const db = new Database(live)
  db.pragma('journal_mode = WAL')
  db.pragma('wal_autocheckpoint = 0')
  runMigrations(db)
  db.pragma('wal_checkpoint(TRUNCATE)')
  db.prepare("INSERT INTO assets (id, title, file_path, type) VALUES (1, 'Órgão', ?, 'ambience')").run(sound)
  db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'Máscaras', 'campaign');
    INSERT INTO investigators (investigation_id, player_name, character_name, sanity) VALUES (1, 'J', 'Ada', 61);
    INSERT INTO asset_tags (asset_id, tag) VALUES (1, 'igreja');
    INSERT INTO playlists (id, investigation_id, name) VALUES (1, 1, 'Noite');
    INSERT INTO playlist_items (playlist_id, asset_id) VALUES (1, 1);
    INSERT INTO session_logs (investigation_id, event_type) VALUES (1, 'session_start');
    INSERT INTO settings (key, value) VALUES ('masterVolume', '0.4');
    INSERT INTO scenes (id, investigation_id, name) VALUES (1, 1, 'Porta');
    INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (1, 0, 'loop_start', 1);
  `)
  for (const suffix of ['', '-wal', '-shm']) copyFileSync(live + suffix, join(legacy, `tenebrisona.db${suffix}`))
  db.close()

  // Without the switch, the app takes the path of a normal start. The switch did its work before this script:
  // Chromium is already in the temporary folder. The error window of the system would wait for a click.
  const preload = join(appData, 'preload.cjs')
  writeFileSync(preload, `
    const { app, dialog } = require('electron')
    app.setPath('appData', ${JSON.stringify(appData)})
    if (app.getPath('appData') !== ${JSON.stringify(appData)}) process.exit(2)
    app.commandLine.removeSwitch('user-data-dir')
    dialog.showErrorBox = (title, text) => require('node:fs').writeFileSync(${JSON.stringify(join(appData, 'error.txt'))}, title + '\\n' + text)
  `)
  return { appData, legacy, data, preload, launch: () => launchApp(data, { preload }) }
}

const snapshot = (folder) => readdirSync(folder, { recursive: true }).sort().map((name) => {
  const stat = statSync(join(folder, name))
  return [name, stat.mtimeMs, stat.isFile() ? readFileSync(join(folder, name)).toString('base64') : null]
})

const readApp = () => app.evaluate(async () => {
  const [asset] = await window.api.getAllAssets()
  const response = await fetch(`tenebris-asset://asset/${asset.id}`).catch((error) => ({ status: String(error) }))
  return {
    investigations: (await window.api.getInvestigations()).map(({ title }) => title),
    volume: (await window.api.getSettings()).masterVolume,
    path: asset.file_path,
    tags: asset.tags,
    sound: response.status,
    bytes: response.arrayBuffer ? (await response.arrayBuffer()).byteLength : 0
  }
})

test('the new version opens with everything from the old folder, and works without it', async () => {
  const { legacy, data, launch } = createComputer('upgrade')
  const before = snapshot(legacy)
  app = await launch()
  const expected = {
    investigations: ['Máscaras'], volume: 0.4, path: join(data, 'downloads', 'Órgão da igreja.wav'),
    tags: ['igreja'], sound: 200, bytes: 192_044
  }
  assert.deepEqual(await readApp(), expected)
  assert.deepEqual(snapshot(legacy), before)
  await app.close()
  assert.ok(existsSync(join(data, 'tenebrisona.db.before-0.1.0.bak')))
  assert.equal(readFileSync(join(data, 'migration.log'), 'utf8').trim().split('\n').length, 1)

  rmSync(legacy, { recursive: true })
  app = await launch()
  assert.deepEqual(await readApp(), expected)
  await app.close()
  assert.equal(readFileSync(join(data, 'migration.log'), 'utf8').trim().split('\n').length, 1)
})

test('a damaged old database is explained, and the app does not open empty', async () => {
  const { appData, legacy, data, launch } = createComputer('damaged')
  for (const suffix of ['-wal', '-shm']) rmSync(join(legacy, `tenebrisona.db${suffix}`))
  writeFileSync(join(legacy, 'tenebrisona.db'), 'broken '.repeat(1000))
  const before = snapshot(legacy)
  await assert.rejects(launch(), /closed before it opened/)
  const text = readFileSync(join(appData, 'error.txt'), 'utf8')
  assert.match(text, /não conseguiu trazer os seus dados/)
  assert.match(text, /O banco de dados antigo está danificado/)
  assert.ok(!existsSync(join(data, 'tenebrisona.db')))
  assert.deepEqual(snapshot(legacy), before)
})

test('the app waits for the old version to close', { skip: process.platform !== 'win32' }, async () => {
  const { appData, legacy, data, launch } = createComputer('in-use')
  const old = new Database(join(legacy, 'tenebrisona.db'))
  old.prepare('SELECT * FROM assets').all()
  try {
    await assert.rejects(launch(), /closed before it opened/)
    assert.match(readFileSync(join(appData, 'error.txt'), 'utf8'), /Os dados estão em uso/)
    assert.ok(!existsSync(join(data, 'tenebrisona.db')))
  } finally {
    old.close()
  }
  // The graphics process of Chromium outlives the app for a moment, and a copy opened over its cache hangs.
  // Windows does not rename a folder with an open file
  const cache = join(data, 'ShaderCache')
  await waitFor(() => {
    if (!existsSync(cache)) return true
    renameSync(cache, `${cache}-free`)
    renameSync(`${cache}-free`, cache)
    return true
  }, 'the copy that closed to leave its folder', 60_000)
  app = await launch()
  assert.deepEqual((await readApp()).investigations, ['Máscaras'])
  await app.close()
})

test('a folder chosen in the command line never receives the old data', async () => {
  const { appData, legacy } = createComputer('chosen')
  const chosen = join(appData, 'chosen')
  // Only the folder of the applications changes: the switch stays
  const preload = join(appData, 'only-app-data.cjs')
  writeFileSync(preload, `require('electron').app.setPath('appData', ${JSON.stringify(appData)})`)
  const before = snapshot(legacy)
  app = await launchApp(chosen, { preload })
  assert.deepEqual(await app.evaluate(() => window.api.getInvestigations()), [])
  await app.close()
  assert.ok(existsSync(join(chosen, 'tenebrisona.db')))
  assert.ok(!existsSync(join(chosen, 'migration.log')))
  assert.ok(!existsSync(join(appData, 'Tenebrisona')))
  assert.deepEqual(snapshot(legacy), before)
})
