/** A whole chase, from the preparation to the timeline, with what is heard on the way. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const SOUNDS = [['Chuva', 'ambience'], ['Valsa', 'music'], ['Corrida', 'music']]

let dir, vite, app
/** What plays, with the level of the Meter and the chase. */
const heard = () => app.evaluate(async () => {
  const [{ AssetPlayer }, { ContinuousScenePlayer }, { PlaylistPlayer }, { useAudioStore }, { useChaseStore }, { useMythosStore }] = await Promise.all([
    import('/src/audio/AssetPlayer.ts'), import('/src/audio/ContinuousScenePlayer.ts'), import('/src/audio/PlaylistPlayer.ts'),
    import('/src/state/audio.store.ts'), import('/src/state/chase.store.ts'), import('/src/state/mythos.store.ts')
  ])
  const { assets } = useAudioStore.getState()
  const { isActive, role, style, distance, round } = useChaseStore.getState()
  return {
    sounds: [...AssetPlayer.getPlayingIds()].map((id) => assets.find((asset) => asset.id === id).title).sort(),
    scene: ContinuousScenePlayer.getState().scene?.name ?? null,
    playlist: PlaylistPlayer.getState().playback?.name ?? null,
    level: useMythosStore.getState().level,
    chase: { isActive, role, style, distance, round }
  }
})
const until = (check, what) => waitFor(async () => check(await heard()), what)
const inPanel = (text) => app.click(text, '.chase-panel')
const openChase = () => app.evaluate(() => document.querySelector('[data-station="chase"]').click())
const investigation = () => app.evaluate(async () => (await window.api.getInvestigations())[0])
const chaseLog = () => app.evaluate(async () => (await window.api.getSessionLog(1)).filter(({ event_type }) => event_type.startsWith('chase_'))
  .map(({ event_type, payload_json }) => [event_type, JSON.parse(payload_json)]))
/** The peak of what reaches the speakers during this time. */
const peak = (seconds) => app.evaluate(async (seconds) => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const meter = AudioEngine.ctx.createAnalyser()
  meter.fftSize = 2048
  AudioEngine.bus.madnessBus.connect(meter)
  const samples = new Float32Array(meter.fftSize)
  let peak = 0
  const end = performance.now() + seconds * 1000
  while (performance.now() < end) {
    meter.getFloatTimeDomainData(samples)
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  AudioEngine.bus.madnessBus.disconnect(meter)
  return peak
}, seconds)

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const [i, [title]] of SOUNDS.entries()) writeTone(join(dir, `${title}.wav`), { seconds: 20, frequency: 200 + i * 60, amplitude: 0.1, sampleRate: 8000 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir, sounds) => {
    const ids = []
    for (const [title, type] of sounds) ids.push((await window.api.importAsset({ title, type, file_path: `${dir}/${title}.wav` })).asset.id)
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Fuga', type: 'oneshot', notes: '' })
    await window.api.createScene({
      investigation_id, name: 'Cais', kind: 'continuous', notes: '', show_in_live: 1, music_mode: 'track', playlist_id: null, music_asset_id: ids[1], music_volume: 0.8,
      mythos_level: 2, ambience_layers: [{ asset_id: ids[0], volume: 0.8, enabled: 1 }], stings: [], sting_min_interval_s: 20, sting_max_interval_s: 40, crossfade_ms: 500
    })
    const { id } = await window.api.createPlaylist({ investigation_id, name: 'Correria', mode: 'loop' })
    await window.api.addPlaylistItem({ playlist_id: id, asset_id: ids[2], position: 0 })
  }, dir.replaceAll('\\', '/'), SOUNDS)
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Fuga')
  await app.waitForText('Preparo')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('Preparo keeps the place and the music of the chases of the investigation', async () => {
  await app.click('Tensão', '.session-tabs')
  await inPanel('Tocar Playlist')
  await app.waitForText('Nada escolhido')
  await app.evaluate(() => {
    for (const [label, text] of [['Playlist da perseguição', 'Correria'], ['Terreno', 'Veículo 1920']]) {
      const select = [...document.querySelectorAll('.chase-panel select')].find((node) => node.getAttribute('aria-label') === label)
      select.value = [...select.options].find((option) => option.text === text).value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await waitFor(async () => {
    const { chase_style, chase_music_mode, chase_playlist_id } = await investigation()
    return chase_style === 'vehicle' && chase_music_mode === 'playlist' && chase_playlist_id === 1
  }, 'the choices in the database')
})

test('a chase takes the music, grows until they are within reach, and gives everything back when they escape', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await app.click('Cais')
  await until(({ sounds, level }) => sounds.join() === 'Chuva,Valsa' && level === 2, 'the scene')
  await openChase()
  await inPanel('Iniciar Perseguição')
  await until(({ sounds, playlist }) => sounds.join() === 'Chuva,Corrida' && playlist === 'Correria', 'the music of the chase, over the rain')
  assert.deepEqual((await heard()).chase, { isActive: true, role: 'flee', style: 'vehicle', distance: 3, round: 1 })

  await app.click('5 Distante')
  await sleep(2500)
  const far = await peak(2)
  for (let i = 0; i < 4; i++) await inPanel('Aproximou')
  await until(({ chase }) => chase.distance === 1, 'the closest step')
  await sleep(2500)
  const near = await peak(2)
  assert.ok(far > 0.02, `it is heard from afar: ${far}`)
  assert.ok(near > far * 1.3, `it grows: ${far} to ${near}`)

  await app.press('t', 'KeyT', 84)
  await app.press('g', 'KeyG', 71)
  await app.press('d', 'KeyD', 68)
  // A level that the Keeper changes on the way goes back too
  await app.press('e', 'KeyE', 69)
  await until(({ level, chase }) => level === 3 && chase.distance === 2, 'the keys')
  await inPanel('Escaparam')
  await until(({ sounds, playlist, scene, level, chase }) =>
    sounds.join() === 'Chuva,Valsa' && playlist === null && scene === 'Cais' && level === 2 && !chase.isActive, 'what was heard before')
})

test('being caught cuts the music of the chase and brings the encounter', async () => {
  await app.press('p', 'KeyP', 80)
  await until(({ playlist, chase }) => playlist === 'Correria' && chase.isActive, 'another chase')
  await inPanel('Capturados')
  await until(({ playlist, level, chase }) => playlist === null && level === 3 && !chase.isActive, 'the end')
  assert.ok((await peak(1)) > 0.1, 'the blow')
})

test('"Parar tudo" ends a chase without a blow, and Preparo leads to one that goes on', async () => {
  await app.press('q', 'KeyQ', 81)
  await app.press('p', 'KeyP', 80)
  await until(({ playlist }) => playlist === 'Correria', 'the chase')
  await app.click('Preparo', '.session-modes')
  await app.click('Sons', '.session-tabs')
  await app.evaluate(() => document.querySelector('.signal-chase').click())
  await waitFor(() => app.evaluate(() => document.querySelector('#session-tab-tension').getAttribute('aria-selected') === 'true'), 'the tab of the tension')
  await app.click('Parar tudo')
  await until(({ sounds, playlist, scene, chase }) => sounds.length === 0 && playlist === null && scene === null && !chase.isActive, 'silence')
  await sleep(700)
  assert.ok((await peak(0.6)) < 0.001, 'nothing of the chase is left')
})

test('the timeline tells each chase', async () => {
  const events = [
    ['chase_started', { role: 'flee', style: 'vehicle', distance: 3 }],
    ['chase_obstacle', { result: 'failed', from: 1, distance: 1 }],
    ['chase_obstacle', { result: 'cleared', from: 1, distance: 1 }],
    ['chase_escaped', { role: 'flee', style: 'vehicle', rounds: 1 }],
    ['chase_started', { role: 'flee', style: 'vehicle', distance: 3 }],
    ['chase_caught', { role: 'flee', style: 'vehicle', rounds: 1 }],
    ['chase_started', { role: 'flee', style: 'vehicle', distance: 3 }]
  ]
  await waitFor(async () => (await chaseLog()).length === events.length, 'the events')
  assert.deepEqual(await chaseLog(), events)
  await app.click('Linha do tempo', '.session-tabs')
  await app.waitForText('Perseguição iniciada: Fuga, Veículo 1920')
  await app.waitForText('Perseguição: os investigadores escaparam')
})
