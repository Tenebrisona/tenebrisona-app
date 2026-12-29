import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const SOUNDS = { Chuva: 'ambience', 'Vento no sótão': 'ambience', Incêndio: 'ambience', Tiro: 'sfx', Trovão: 'sfx', 'Porta rangendo': 'sfx' }

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
}
/** What is heard of the scene, by the name of the sound. */
const heard = () => app.evaluate(async () => {
  const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
  const { ContinuousScenePlayer } = await import('/src/audio/ContinuousScenePlayer.ts')
  const { useAudioStore } = await import('/src/state/audio.store.ts')
  const playing = AssetPlayer.getPlayingIds()
  const { scene, mix, layerIds } = ContinuousScenePlayer.getState()
  const gains = useAudioStore.getState().assets.filter(({ id, type }) => type === 'ambience' && playing.has(id)).map(({ id, title }) => [title, Math.round(AssetPlayer.loopGain(id) * 100)])
  return { scene: scene?.name ?? null, count: layerIds.length, gains: Object.fromEntries(gains), intensity: mix.intensity, isPaused: mix.areStingsPaused }
})
const run = () => app.evaluate(async () => {
  const { running } = (await import('/src/features/soundboard/scene-player.ts')).useScenePlayer.getState()
  return running && [running.run.next, running.run.status]
})
const isOpen = () => app.evaluate(() => document.querySelector('#atmosphere-mix').matches(':popover-open'))
const slide = (label, value) => app.evaluate((label, value) => {
  const input = document.querySelector(`input[aria-label="${label}"]`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, label, value)
const box = (selector) => app.evaluate((selector) => {
  const { left, top, right, bottom } = document.querySelector(selector).getBoundingClientRect()
  return { left, top, right, bottom }
}, selector)

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const name of Object.keys(SOUNDS)) writeTone(join(dir, `${name}.wav`), { seconds: 2, amplitude: 0.1 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir, sounds) => {
    const ids = {}
    for (const [title, type] of Object.entries(sounds)) ids[title] = (await window.api.importAsset({ title, type, file_path: `${dir}/${title}.wav` })).asset.id
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'campaign', notes: '' })
    const layer = (title, change) => ({ asset_id: ids[title], volume: 0.5, enabled: 1, levels_mask: 7, ...change })
    const atmosphere = (name, change) => window.api.createScene({
      investigation_id, name, kind: 'continuous', music_mode: 'keep', playlist_id: null, music_asset_id: null, music_volume: 1, mythos_level: null,
      ambience_layers: [], stings: [], sting_min_interval_s: 300, sting_max_interval_s: 600, crossfade_ms: 500, ...change
    })
    await atmosphere('Mansão', {
      ambience_layers: [layer('Chuva'), layer('Vento no sótão', { levels_mask: 6 }), layer('Incêndio', { enabled: 0 })],
      stings: [layer('Trovão'), layer('Tiro', { levels_mask: 4 })]
    })
    await atmosphere('Porão', { ambience_layers: [layer('Vento no sótão')] })
  }, dir.replaceAll('\\', '/'), SOUNDS)
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.waitForText('Preparo')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

const choose = (label, option) => waitFor(() => app.evaluate((label, option) => {
  const select = document.querySelector(`select[aria-label="${label}"]`)
  const chosen = [...(select?.options ?? [])].find(({ text }) => text === option)
  if (!chosen) return false
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, chosen.value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}, label, option), `option "${option}" of "${label}"`)

test('the scene that is on is mixed in a panel that moves nothing, and stays as it was saved', async () => {
  await app.click('Ao Vivo', '.session-modes')
  assert.equal(await app.evaluate(() => document.querySelector('.mix-atmosphere').disabled), true)
  assert.equal(await app.evaluate(() => document.querySelector('.now-go')), null)
  await app.click('Mansão', '.scene-strip')
  await waitFor(async () => (await heard()).gains.Chuva === 50, 'the rain')
  const before = await box('.soundboard-grid')
  await app.click('Atmosfera', '.now-playing')
  await waitFor(isOpen, 'the panel')
  assert.deepEqual(await box('.soundboard-grid'), before)

  await slide('Volume de Chuva agora', 0.9)
  await app.click('Incêndio na cena')
  await waitFor(async () => JSON.stringify((await heard()).gains) === JSON.stringify({ Chuva: 90, Incêndio: 50 }), 'the fire to come in')
  await slide('Macro-Intensidade', 0)
  await waitFor(async () => (await heard()).gains.Incêndio === 13, 'a calm scene')
  await app.click('Pausar os automáticos')
  assert.equal((await heard()).isPaused, true)
  // Asked for by its name, one strikes also during the pause, and is recorded
  await app.click('Golpear Trovão agora')
  await waitFor(() => app.evaluate(async () => {
    // It writes in batches
    await (await import('/src/features/investigations/session-log.store.ts')).useSessionLogStore.getState().flush()
    return (await window.api.getSessionLog(1)).some(({ event_type, payload_json }) => event_type === 'continuous_scene_sting' && payload_json.includes('Trovão'))
  }), 'the sting in the timeline')
  assert.equal(await app.evaluate(() => document.querySelector('[aria-label="Golpear Tiro agora"]').disabled), true)

  for (const [width, height] of [[1920, 1080], [1280, 720], [800, 600]]) {
    await setSize(width, height)
    await shot(`live-mix-${width}`)
    const panel = await box('#atmosphere-mix')
    assert.ok(panel.left >= 0 && panel.right <= width && panel.bottom <= height, `${width}x${height}: ${JSON.stringify(panel)}`)
    const isWide = await app.evaluate(() => [...document.querySelectorAll('#atmosphere-mix, #atmosphere-mix .mix-row, .now-playing')].some((node) => node.scrollWidth > node.clientWidth + 1))
    assert.equal(isWide, false, `${width}x${height}`)
  }
  await setSize(1280, 720)

  // Esc closes only the panel
  await app.press('Escape', 'Escape', 27)
  await waitFor(async () => !(await isOpen()), 'the panel to close')
  assert.equal((await heard()).scene, 'Mansão')
  assert.equal(await app.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Atmosfera: stings automáticos pausados')
  await app.press('Enter', 'Enter', 13)
  await waitFor(isOpen, 'the panel again')
  await app.click('Voltar ao preparado')
  await waitFor(async () => JSON.stringify((await heard()).gains) === JSON.stringify({ Chuva: 50 }), 'the prepared scene')
  const [saved] = await app.evaluate(() => window.api.getScenes(1))
  assert.deepEqual(saved.ambience_layers.map(({ volume, enabled }) => [volume, enabled]), [[0.5, 1], [0.5, 1], [0.5, 0]])
  await app.press('Escape', 'Escape', 27)
  await app.press('Escape', 'Escape', 27)
  await waitFor(async () => (await heard()).scene === null, 'the scene to end')
})

test('a scene with a cue is written in Preparo', async () => {
  await app.click('Preparo', '.session-modes')
  await app.click('Cenas', '.session-tabs')
  await app.click('Nova cena')
  await app.click('Cena Sequencial')
  await app.fill('dialog input', 'O alçapão')
  await app.click('Som do passo 1')
  await app.pickSound('Porta rangendo')
  await app.click('Adicionar passo')
  await choose('Ação do passo 2', 'Aguardar deixa (GO)')
  assert.equal(await app.evaluate(() => document.querySelector('[aria-label="Espera do passo 2, em segundos"]')), null)
  await app.click('Adicionar passo')
  await choose('Ação do passo 3', 'Trocar a cena contínua')
  await app.click('Criar cena', 'dialog')
  await app.waitForText('Passo 3: escolha a cena contínua')
  await choose('Cena do passo 3', 'Porão')
  await app.click('Adicionar passo')
  await choose('Ação do passo 4', 'Aguardar deixa (GO)')
  await app.click('Adicionar passo')
  await choose('Ação do passo 5', 'Nível do Mythos Meter')
  await choose('Nível do passo 5', 'III, Encontro')
  for (const [width, height] of [[1280, 720], [800, 600]]) {
    await setSize(width, height)
    await shot(`cue-form-${width}`)
    assert.equal(await app.evaluate(() => [...document.querySelectorAll('dialog, .scene-steps li')].some((node) => node.scrollWidth > node.clientWidth + 1)), false)
  }
  await setSize(1280, 720)
  await app.click('Criar cena', 'dialog')
  await waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the dialog to close')
  await shot('cue-card')
})

test('the scene waits for the GO, by its button and by its key', async () => {
  await app.click('Ao Vivo', '.session-modes')
  const grid = await box('.soundboard-grid')
  assert.equal(await app.evaluate(() => document.querySelector('.now-go').disabled), true)
  await app.press('F1', 'F1', 112)
  await waitFor(async () => (await heard()).scene === 'Mansão', 'the first scene')
  await app.click('O alçapão', '.scene-strip')
  await waitFor(async () => String(await run()) === '1,waiting', 'the first cue')
  await app.waitForText('2 de 5: Aguarda GO')
  for (const [width, height] of [[1920, 1080], [1280, 720], [800, 600]]) {
    await setSize(width, height)
    await shot(`live-go-${width}`)
    assert.equal(await app.evaluate(() => document.querySelector('.now-playing').scrollWidth > document.querySelector('.now-playing').clientWidth + 1), false)
  }
  await setSize(1280, 720)
  assert.deepEqual(await box('.soundboard-grid'), grid)
  assert.equal(await app.evaluate(() => document.querySelector('.now-go').title), 'GO: Ir para Porão')
  await sleep(1500)
  assert.deepEqual(await run(), [1, 'waiting'])
  await app.click('GO: seguir com a cena')
  await waitFor(async () => (await heard()).scene === 'Porão' && String(await run()) === '3,waiting', 'the second cue, in the other scene')
  await app.press('o', 'KeyO', 79)
  await waitFor(async () => (await run()) === null, 'the end')
  assert.equal(await app.evaluate(async () => (await import('/src/state/mythos.store.ts')).useMythosStore.getState().level), 3)
  assert.equal((await heard()).scene, 'Porão')
})
