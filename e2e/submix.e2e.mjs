/** The mix of the table: each channel measured in the real app during a continuous scene, and what stays for the next time. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

/** One pitch for each sound, so that a filter tells them apart in the output. */
const SOUNDS = { stem: 330, rain: 1100, shot: 3700 }
const DIALOGUE_DB = 20 * Math.log10(0.18)

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const mix = () => app.evaluate(async () => {
  const { volumes, muted, dialogueMode } = (await import('/src/state/volume.store.ts')).useVolumeStore.getState()
  return { volumes, muted: Object.keys(muted).filter((channel) => muted[channel]), dialogueMode }
})
/** Level of each pitch at the end of everything, in dB below the first measure. */
const measure = () => app.evaluate(async (sounds) => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  if (!window.taps) {
    window.taps = Object.entries(sounds).map(([name, frequency]) => {
      const analyser = new AnalyserNode(AudioEngine.ctx, { fftSize: 16_384 })
      const filters = [0, 1].map(() => new BiquadFilterNode(AudioEngine.ctx, { type: 'bandpass', frequency, Q: 12 }))
      AudioEngine.output.connect(filters[0]).connect(filters[1]).connect(analyser)
      return { name, analyser }
    })
    await new Promise((resolve) => setTimeout(resolve, 600))
  }
  const samples = new Float32Array(16_384)
  return Object.fromEntries(window.taps.map(({ name, analyser }) => {
    analyser.getFloatTimeDomainData(samples)
    return [name, 10 * Math.log10(samples.reduce((sum, x) => sum + x * x, 0) / samples.length + 1e-12)]
  }))
}, SOUNDS)
/** After the longest fade and one whole window of the measure. */
const settled = async () => {
  await sleep(1100)
  return measure()
}
const near = (level, expected, message) => assert.ok(Math.abs(level - expected) < 1, `${message}: ${level.toFixed(1)} dB, not ${expected.toFixed(1)}`)
const silent = (level, full, message) => assert.ok(level < full - 35, `${message}: ${level.toFixed(1)} dB`)
const setVolume = (label, value) => app.evaluate((label, value) => {
  const input = document.querySelector(`.submix-panel [aria-label="${label}"]`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, label, value)
const runningScene = () => app.evaluate(async () => (await import('/src/audio/ContinuousScenePlayer.ts')).ContinuousScenePlayer.getState().scene?.name ?? null)
const openLive = async () => {
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => app.evaluate(() => document.querySelector('.scene-button') !== null), 'the scene')
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const [name, frequency] of Object.entries(SOUNDS)) writeTone(join(dir, `${name}.wav`), { seconds: name === 'shot' ? 9 : 4, amplitude: 0.1, frequency })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir) => {
    const add = async (title, type) => (await window.api.importAsset({ title, type, file_path: `${dir}/${title}.wav` })).asset.id
    const [stem, rain, shot] = [await add('stem', 'music'), await add('rain', 'ambience'), await add('shot', 'sfx')]
    await window.api.updateAsset(shot, { duck_ambient: 0 })
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'campaign', notes: '' })
    const layer = (asset_id) => ({ asset_id, volume: 1, enabled: 1, levels_mask: 7 })
    await window.api.createScene({
      investigation_id, kind: 'continuous', name: 'O porão', music_mode: 'keep', playlist_id: null, music_asset_id: null, music_volume: 1,
      mythos_level: null, use_music_stems: 1, music_stems: [layer(stem)], replaces_mythos_layers: 0, sting_mythos_scale: 0,
      ambience_layers: [layer(rain)], stings: [], sting_min_interval_s: 60, sting_max_interval_s: 60, crossfade_ms: 500
    })
  }, dir.replaceAll('\\', '/'))
  await app.reload()
  await openLive()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

let full
test('during a continuous scene, the music and the ambience go to silence one without the other', async () => {
  await app.press('F1', 'F1', 112)
  await waitFor(async () => (await runningScene()) === 'O porão', 'the scene')
  await sleep(1500)
  await app.press('1', 'Digit1', 49)
  full = await settled()
  for (const [name, level] of Object.entries(full)) assert.ok(level > -45, `${name} is not heard: ${level}`)

  await app.click('Submix', '.session-mix')
  await app.click('Silenciar a música', '.submix-panel')
  await app.waitForText('Silenciado')
  await shot('submix-music-muted')
  let now = await settled()
  silent(now.stem, full.stem, 'the music')
  near(now.rain, full.rain, 'the ambience')
  near(now.shot, full.shot, 'the effect')

  await app.click('Silenciar a música', '.submix-panel')
  await app.click('Silenciar o ambiente', '.submix-panel')
  now = await settled()
  near(now.stem, full.stem, 'the music')
  silent(now.rain, full.rain, 'the ambience')
  await app.click('Silenciar o ambiente', '.submix-panel')
  await app.click('Silenciar os efeitos', '.submix-panel')
  await app.press('1', 'Digit1', 49)
  now = await settled()
  silent(now.shot, full.shot, 'the effect')
  near(now.stem, full.stem, 'the music')
  near(now.rain, full.rain, 'the ambience')
  await app.click('Silenciar os efeitos', '.submix-panel')
})

test('Esc closes only the panel, and the scene goes on', async () => {
  await app.press('Escape', 'Escape', 27)
  assert.equal(await app.evaluate(() => document.querySelector('.submix-panel').matches(':popover-open')), false)
  assert.equal(await runningScene(), 'O porão')
  assert.match(await app.evaluate(() => document.activeElement.className), /mix-open/)
})

test('a click outside closes the panel and does its own work', async () => {
  await app.click('Submix', '.session-mix')
  await app.click('Pausar', '.session-header')
  assert.equal(await app.evaluate(() => document.querySelector('.submix-panel').matches(':popover-open')), false)
  await app.click('Retomar', '.session-header')
  await app.click('Submix', '.session-mix')
  await app.click('Submix', '.session-mix')
  assert.equal(await app.evaluate(() => document.querySelector('.submix-panel').matches(':popover-open')), false, 'the same button closes it')
})

test('the dialogue mode lowers only the music, by the button or by L, and gives it back', async () => {
  await app.press('l', 'KeyL', 76)
  assert.equal((await mix()).dialogueMode, true)
  assert.equal(await app.evaluate(() => document.querySelector('.mix-dialogue').getAttribute('aria-pressed')), 'true')
  await shot('submix-dialogue')
  let now = await settled()
  near(now.stem, full.stem + DIALOGUE_DB, 'the music')
  near(now.rain, full.rain, 'the ambience')
  await app.click('Modo Diálogo', '.session-mix')
  now = await settled()
  near(now.stem, full.stem, 'the music')
})

test('the balance comes back with one click, which is off while there is nothing to restore', async () => {
  await app.click('Submix', '.session-mix')
  const isOff = () => app.evaluate(() => document.querySelector('.submix-restore').getAttribute('aria-disabled'))
  assert.equal(await isOff(), 'true')
  await setVolume('Volume do ambiente', '0.2')
  await app.click('Silenciar a música', '.submix-panel')
  assert.equal(await isOff(), 'false')
  await app.click('Restaurar equilíbrio', '.submix-panel')
  assert.deepEqual(await mix(), { volumes: { music: 1, ambience: 1, sfx: 1 }, muted: [], dialogueMode: false })
  assert.equal(await isOff(), 'true')
  await app.press('Escape', 'Escape', 27)
})

test('a mute stays through the menu, and ends with the investigation', async () => {
  await app.click('Submix', '.session-mix')
  await app.click('Silenciar os efeitos', '.submix-panel')
  await app.press('Escape', 'Escape', 27)
  await app.press('l', 'KeyL', 76)
  await app.click('Preparo', '.session-modes')
  await app.click('Menu principal', '.session-header')
  await app.click('Investigações')
  await app.waitForText('Menu principal')
  assert.deepEqual([(await mix()).muted, (await mix()).dialogueMode], [['sfx'], true])
  await app.click('Investigações', '.session-header')
  await waitFor(async () => (await mix()).muted.length === 0 && !(await mix()).dialogueMode, 'the mute to end')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
})

test('the volumes are there when the app opens again, and the mutes are not', async () => {
  await app.click('Submix', '.session-mix')
  await setVolume('Volume da música', '0.4')
  await setVolume('Volume dos efeitos', '0.7')
  await app.click('Silenciar o ambiente', '.submix-panel')
  await app.press('l', 'KeyL', 76)
  await waitFor(() => app.evaluate(async () => (await window.api.getSettings()).sfxVolume === 0.7), 'the volumes saved')
  await app.kill()
  app = await launchApp(join(dir, 'data'))
  assert.deepEqual(await mix(), { volumes: { music: 0.4, ambience: 1, sfx: 0.7 }, muted: [], dialogueMode: false })
  // Before any sound, and not only on the screen
  assert.deepEqual(await app.evaluate(async () => {
    const { Submix } = await import('/src/audio/Submix.ts')
    return ['music', 'ambience', 'sfx'].map((channel) => Number(Submix.inputFor(channel).gain.value.toFixed(3)))
  }), [0.4, 1, 0.7])
  await openLive()
  assert.equal(await app.evaluate(() => document.querySelector('.mix-open').getAttribute('aria-label')), 'Submix: há um volume abaixo de 100%')
})
