/**
 * A sound that only serves the app stays out of every screen of a campaign and of the library,
 * until the Keeper imports it there. What an old playlist or scene already has goes on working.
 */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const HIDDEN = ['Trovoada do pacote', 'Grito do surto', 'Pancada velha']
let dir, vite, app, choices
const path = (name) => join(dir, `${name}.wav`)
const call = (name, ...args) => app.evaluate((name, args) => window.api[name](...args), name, args)
const text = (selector) => app.evaluate((selector) =>
  [...document.querySelectorAll(selector)].map((node) => node.textContent.replace(/\s+/g, ' ').trim()).join(' | '), selector)
const waitForIn = (selector, part) => waitFor(async () => (await text(selector)).includes(part), `"${part}" in ${selector}`)
const assertHidden = async (selector) => {
  const found = await text(selector)
  assert.notEqual(found, '', `nothing in ${selector}`)
  for (const title of HIDDEN) assert.ok(!found.includes(title), `${title} is in ${selector}: ${found}`)
}

before(async () => {
  dir = createDataDir()
  choices = join(dir, 'choices.json')
  vite = await startVite()
  app = await launchApp(join(dir, 'data'), { openFrom: choices })
  for (const [i, title] of ['Porta', 'Chuva', 'Valsa', 'Tango', ...HIDDEN].entries()) writeTone(path(title), { seconds: 1 + i / 4, frequency: 200 + i * 30 })
  const add = async (title, type, change, native_only) => {
    const { asset } = await call('importAsset', { title, type, file_path: path(title), native_only })
    if (change) await call('updateAsset', asset.id, change)
    return asset.id
  }
  await add('Porta', 'sfx', { tags: ['Casa'] })
  await add('Chuva', 'ambience')
  const valsa = await add('Valsa', 'music', { bpm: 90, key: 'Am' })
  await add('Tango', 'music', { bpm: 91, key: 'Am' })
  // From an older version: a campaign already had it
  const old = await add('Pancada velha', 'sfx', { tags: ['Surto'] }, true)
  const { id } = await call('createInvestigation', { title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
  const playlist = await call('createPlaylist', { investigation_id: id, name: 'Noite', mode: 'oneshot' })
  await call('addPlaylistItem', { playlist_id: playlist.id, asset_id: valsa, position: 0 })
  await call('addPlaylistItem', { playlist_id: playlist.id, asset_id: old, position: 1 })
  await call('createScene', { investigation_id: id, name: 'Porão', steps: [{ kind: 'effect', asset_id: old, delay_ms: 0 }] })
  await app.reload()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('what enters by the tabs of effects, or by a pack, does not enter the library', async () => {
  mkdirSync(join(dir, 'pacote'))
  writeTone(join(dir, 'pacote', 'Trovoada do pacote.wav'), { seconds: 2, frequency: 120 })
  writeFileSync(join(dir, 'pacote', 'manifest.json'), JSON.stringify({
    version: 1, pack_name: 'Noite',
    entries: [{ slot_id: 'mythos.level2_drone', file: 'Trovoada do pacote.wav', license: 'CC0', source_url: 'https://a.b', author: 'Ana' }]
  }))
  writeFileSync(choices, JSON.stringify([join(dir, 'pacote', 'manifest.json')]))
  await app.click('Liber Azathoth')
  await waitForIn('.liber-status', '4 sons')
  await app.click('Efeitos Nativos')
  await app.click('Importar pacote')
  await waitForIn('dialog[open]', '1 som entrou.')
  await app.click('Fechar')
  await app.click('Efeitos Psicológicos')
  await app.click('Ajustes de Mania')
  await app.chooseFiles('[data-bout=mania] input[type=file]', [path('Grito do surto')])
  await waitForIn('[data-bout=mania] .stinger-status', '1 sting adicionado.')

  await app.click('Biblioteca')
  await waitForIn('.liber-status', '4 sons')
  await assertHidden('.library-list')
  assert.ok(!(await text('.library-filters')).includes('Surto'), 'its tag is a filter')
})

test('the campaign does not see them', async () => {
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Sons', '.session-tabs')
  await waitForIn('.soundboard-grid', 'Porta')
  await assertHidden('.feature-soundboard')
  assert.ok(!(await text('.soundboard-filter')).includes('Surto'))

  await app.click('Playlists', '.session-tabs')
  await waitForIn('.deck-items', 'Pancada velha') // the old one goes on in its place
  await app.click('Adicionar sons')
  await waitForIn('.sound-rows', 'Porta')
  await assertHidden('.sound-rows')
  await app.click('Pronto')

  await app.click('Cenas', '.session-tabs')
  await waitForIn('.deck-items', 'Pancada velha')
  await app.click('Nova cena')
  await app.click('Cena Sequencial')
  await app.click('Som do passo 1')
  await waitForIn('.sound-rows', 'Porta')
  await assertHidden('.sound-rows')
  await app.click('Cancelar')
  await app.click('Cancelar')
  await app.click('Editar Porão')
  // Only this scene offers it, or saving the scene would lose the step
  await app.click('Som do passo 1: Pancada velha')
  const offered = await app.evaluate(() => [...document.querySelectorAll('dialog[open] .sound-row-pick')].map((row) => [row.querySelector('.sound-facts-title').textContent, row.ariaPressed]))
  assert.deepEqual(offered, [['Pancada velha', 'true'], ['Porta', 'false']])
  await app.click('Cancelar')
  await app.click('Cancelar')
})

test('the music that matches comes from the library alone', async () => {
  const [{ id }] = (await call('getAllAssets')).filter(({ title }) => title === 'Trovoada do pacote')
  await call('updateAsset', id, { type: 'music', bpm: 90, key: 'Am' })
  await app.evaluate(async (id) => (await import('/src/state/audio.store.ts')).useAudioStore.getState().updateAsset(id, { type: 'music', bpm: 90, key: 'Am' }), id)
  await app.click('Sons', '.session-tabs')
  await app.click('Valsa', '.soundboard-loops')
  await app.click('Tensão', '.session-tabs')
  await waitForIn('.mythos-compatible', 'Tango')
  await assertHidden('.mythos-compatible')
  await app.click('Parar tudo')
})

test('in Ao Vivo they have no button and no key', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await waitForIn('.soundboard-grid', 'Porta')
  await assertHidden('.soundboard-grid')
  await assertHidden('.soundboard-loops')
  assert.equal(await app.evaluate(() => document.querySelectorAll('.soundboard-grid button').length), 1)
  await app.click('Preparo', '.session-modes')
})

test('importing it in the library brings it there, once, and the effect keeps it', async () => {
  await app.click('Menu principal')
  await app.click('Liber Azathoth')
  await waitForIn('.liber-status', '4 sons')
  await app.chooseFiles('.library-import input', [path('Grito do surto')])
  await app.waitForText('Importado como Música: Grito do surto')
  await waitForIn('.liber-status', '5 sons')
  const kept = (await call('getAllAssets')).filter(({ title }) => title === 'Grito do surto')
  assert.deepEqual(kept.map(({ is_native_only, type }) => [is_native_only, type]), [[0, 'music']])
  assert.equal((await call('getPsychologicalConfig')).stingers[0].asset_id, kept[0].id)
  await app.chooseFiles('.library-import input', [path('Grito do surto')])
  await app.waitForText('Já na biblioteca, nada mudou: Grito do surto')
  assert.deepEqual(app.problems, [])
})
