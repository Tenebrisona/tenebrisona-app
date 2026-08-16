import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, writeTone } from './driver.mjs'

/** The files of the library in the real app: the windows of the system answer from a list. */
let dir, vite, app, choices
const call = (name, ...args) => app.evaluate((name, args) => window.api[name](...args), name, args)
const choose = (...paths) => writeFileSync(choices, JSON.stringify(paths))
/** What the page hears of an asset. */
const statusOf = (id) => app.evaluate(async (id) => (await fetch(`tenebris-asset://asset/${id}`)).status, id)

before(async () => {
  dir = createDataDir()
  choices = join(dir, 'choices.json')
  vite = await startVite()
  app = await launchApp(join(dir, 'data'), { openFrom: choices })
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('a moved sound is found again, by itself or with its folder, and can be heard', async () => {
  const [rain, bell] = ['Chuva', 'Sino'].map((name) => join(dir, `${name}.wav`))
  writeTone(rain, { seconds: 1 })
  writeTone(bell, { seconds: 2 })
  const { asset } = await call('importAsset', { title: 'Chuva', type: 'ambience', file_path: rain })
  const other = (await call('importAsset', { title: 'Sino', type: 'sfx', file_path: bell })).asset
  await call('updateAsset', asset.id, { volume: 0.4, start_ms: 100, end_ms: 800, tags: ['Noite'] })

  mkdirSync(join(dir, 'novo', 'fundo'), { recursive: true })
  renameSync(rain, join(dir, 'novo', 'fundo', 'Chuva.wav'))
  renameSync(bell, join(dir, 'novo', 'Badalo.wav'))
  assert.deepEqual((await call('checkAssetFiles')).map(({ missing_flag }) => missing_flag), [1, 1])
  assert.equal(await statusOf(asset.id), 404)

  assert.equal(await call('relinkAssetFolder'), null) // no choice left: the Keeper gave up
  choose(join(dir, 'novo'))
  const { relinked, unresolved } = await call('relinkAssetFolder')
  assert.deepEqual(relinked.map(({ id, volume, start_ms, end_ms, tags }) => ({ id, volume, start_ms, end_ms, tags })),
    [{ id: asset.id, volume: 0.4, start_ms: 100, end_ms: 800, tags: ['Noite'] }])
  assert.deepEqual(unresolved, [{ asset_id: other.id, title: 'Sino', reason: 'not_found' }])
  assert.equal(await statusOf(asset.id), 200)

  choose(join(dir, 'novo', 'fundo', 'Chuva.wav'), join(dir, 'novo', 'Badalo.wav'))
  assert.deepEqual(await call('relinkAsset', other.id), { status: 'refused', message: 'Este arquivo já está na biblioteca, como “Chuva”.' })
  assert.equal((await call('relinkAsset', other.id)).status, 'relinked')
  assert.equal(await statusOf(other.id), 200)
})

test('a pack is copied to the library, linked to its slots, and still there after the app opens again', async () => {
  const pack = join(dir, 'pacote')
  mkdirSync(pack)
  writeTone(join(pack, 'drone.wav'), { seconds: 1, frequency: 90 })
  const original = readFileSync(join(pack, 'drone.wav'))
  const credit = { license: 'CC0', source_url: 'https://freesound.org/s/1', author: 'Ana' }
  writeFileSync(join(pack, 'pack.json'), JSON.stringify({
    version: 1, pack_name: 'Noite',
    entries: [
      { slot_id: 'mythos.level2_drone', file: 'drone.wav', gain_db: -6, ...credit },
      { slot_id: 'push.fail_impact', file: '../Chuva.wav', ...credit }
    ]
  }))
  await call('updateSettings', { copyImportsToLibrary: true })
  choose(join(pack, 'pack.json'))
  const { mapped, refused, synthetic } = await call('importNativeSoundPack')
  assert.deepEqual(mapped.map(({ slot_id, isNew }) => [slot_id, isNew]), [['mythos.level2_drone', true]])
  assert.deepEqual(refused.map(({ index }) => index), [1])
  assert.equal(synthetic.length, 24)

  const library = join(dir, 'data', 'library')
  assert.equal(readdirSync(library).length, 1)
  assert.deepEqual(readFileSync(join(library, readdirSync(library)[0])), original)
  assert.deepEqual(readFileSync(join(pack, 'drone.wav')), original)

  await app.close()
  app = await launchApp(join(dir, 'data'))
  const drone = (await call('getNativeSounds')).find(({ slot_id }) => slot_id === 'mythos.level2_drone')
  assert.equal(drone.mode, 'custom')
  assert.equal(await statusOf(drone.custom_asset_id), 200)
  assert.deepEqual((await call('getAllAssets')).find(({ id }) => id === drone.custom_asset_id).credit, { pack_name: 'Noite', ...credit })

  await call('deleteAsset', drone.custom_asset_id)
  assert.equal((await call('getNativeSounds')).every(({ mode }) => mode === 'synthetic'), true)
  assert.ok(existsSync(join(pack, 'drone.wav')))
})
