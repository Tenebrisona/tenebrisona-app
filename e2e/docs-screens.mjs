/**
 * Takes the pictures of the documentation, from the real app and with invented data:
 *
 *   npm run transpile:electron
 *   node e2e/docs-screens.mjs <pt-BR | en-US> [only the pictures with one of these texts, between commas]
 *
 * They go to docs/assets/screens/<language>/. `screens.mjs` is the one that checks
 * every state of the interface; this one only has what the guides show. The frames
 * of the demonstration need ffmpeg to become one file, and are left out without it.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'
import { giveCovers } from './sample-covers.mjs'

const [locale, texts = ''] = process.argv.slice(2)

const LABELS = {
  'pt-BR': {
    investigations: 'Investigações', open: 'Abrir', edit: 'Editar', whole: 'Usar o áudio inteiro', importAs: 'Importar como',
    prep: 'Preparo', live: 'Ao Vivo', vacuum: 'Vácuo', loading: 'Lendo', phone: 'Tomo de', epilogue: 'Epílogo', care: 'Cuidado particular', loops: 'Loops',
    investigators: 'Investigadores', sounds: 'Sons', playlists: 'Playlists', scenes: 'Cenas', tension: 'Tensão', voice: 'Voz', timeline: 'Linha do tempo',
    chaseOn: 'Perseguição ativa', settings: 'Configurações', devices: 'Dispositivos de áudio', exportAll: 'Exportar tudo',
    speakers: 'Alto-falantes', headset: 'Fone de ouvido USB', mic: 'Microfone USB'
  },
  'en-US': {
    investigations: 'Investigations', open: 'Open', edit: 'Edit', whole: null, importAs: 'Import as',
    prep: 'Prep', live: 'Live', vacuum: 'Vacuum', loading: 'Reading', phone: 'Tome of', epilogue: 'Epilogue', care: 'Private care', loops: 'Loops',
    investigators: 'Investigators', sounds: 'Sounds', playlists: 'Playlists', scenes: 'Scenes', tension: 'Tension', voice: 'Voice', timeline: 'Timeline',
    chaseOn: 'Chase under way', settings: 'Settings', devices: 'Audio devices', exportAll: 'Export all',
    speakers: 'Speakers', headset: 'USB headphones', mic: 'USB microphone'
  }
}
const L = LABELS[locale]
if (!L) {
  console.error('Usage: node e2e/docs-screens.mjs <pt-BR | en-US> [texts of the pictures, between commas]')
  process.exit(1)
}
const isEnglish = locale === 'en-US'
const say = (portuguese, english) => (isEnglish ? english : portuguese)
const isWanted = (name) => texts.split(',').some((text) => name.includes(text))
const out = resolve('docs/assets/screens', locale)
const SIZE = { width: 1280, height: 720, mobile: false }

// ---------------------------------------------------------------- sample data

/** [title, type, change, cover]. */
const SOUNDS = [
  [say('Violoncelo no casarão', 'Cello in the manor'), 'music', { bpm: 72, key: 'Am', volume: 0.8 }, 'amber'],
  [say('Valsa para um defunto', 'Waltz for a dead man'), 'music', { bpm: 92, key: 'Em', volume: 0.6 }, 'house'],
  [say('Cântico dos Profundos', 'Hymn of the Deep Ones'), 'music', { bpm: 60, key: 'Ebm' }, 'sea'],
  [say('Jazz no speakeasy', 'Speakeasy jazz'), 'music', { bpm: 96, key: 'C' }, null],
  [say('Chuva sobre o telhado', 'Rain on the roof'), 'ambience', { volume: 0.7 }, 'storm'],
  [say('Vento no sótão', 'Wind in the attic'), 'ambience', {}, null],
  [say('Porto de Innsmouth', 'Innsmouth harbor'), 'ambience', { volume: 0.45 }, 'fog'],
  [say('Porta rangendo', 'Creaking door'), 'sfx', { tags: [say('Casa', 'House')], favorite: 1 }, 'house'],
  [say('Tiro de revólver', 'Revolver shot'), 'sfx', { tags: [say('Combate', 'Combat')] }, null],
  [say('Grito ao longe', 'Distant scream'), 'sfx', { tags: [say('Horror', 'Horror')], favorite: 1 }, 'blood'],
  [say('Trovão', 'Thunder'), 'sfx', { tags: [say('Clima', 'Weather')] }, 'storm'],
  [say('Passos na escada', 'Footsteps on the stairs'), 'sfx', { tags: [say('Casa', 'House')], start_ms: 300, end_ms: 2200 }, 'amber'],
  [say('Relógio à meia-noite', 'Clock at midnight'), 'sfx', { tags: [say('Casa', 'House')] }, null],
  [say('Algo rastejando', 'Something crawling'), 'sfx', { tags: [say('Horror', 'Horror')] }, 'sea'],
  [say('Vidro quebrando', 'Breaking glass'), 'sfx', { tags: [say('Combate', 'Combat')] }, null],
  [say('Telefonista de Arkham', 'Arkham operator'), 'voice', {}, null]
]
const person = (character_name, player_name, sanity, { mythos = 0, dayStart = sanity, phase = { name: 'sane' } } = {}) => ({
  character_name, player_name, status: phase.insanity ? 'insane' : 'alive',
  mind: { sanity, mythos, dayStart, dayLoss: dayStart - sanity, phase }
})
const temporary = { type: 'temporary', hours: 6 }
const HOUSE = say('A Casa Corbitt', 'The Corbitt House')
const HARBOR = say('Sombras sobre o porto', 'Shadows over the harbor')
const DIARY = say('Expedição à Antártida', 'Antarctic expedition')
const PLAYLIST = say('Viagem a Innsmouth', 'Road to Innsmouth')
const PORCH = say('A porta do porão', 'The cellar door')
const RAIN = say('Casarão sob a chuva', 'Manor in the rain')
const FIRST = 'Harvey Walters'
const party = (phase) => [
  person(FIRST, 'Ana', 58, { dayStart: 60 }),
  person('Joana Prado', 'Beatriz', phase ? 41 : 55, { dayStart: phase ? 47 : 55, mythos: 5, phase }),
  person('Henry Armitage', 'Caio', 63, { dayStart: 64, mythos: 8 })
]
const INVESTIGATIONS = [
  { title: HARBOR, type: 'campaign', notes: say('O ônibus sai às 10h. O motorista não responde perguntas.', 'The bus leaves at 10. The driver does not take questions.'),
    people: party({ name: 'bout', insanity: temporary, bout: { kind: 'paranoia', rounds: 4 } }) },
  { title: DIARY, type: 'campaign', notes: say('Alguém contou os pinguins. Sobrou um.', 'Someone counted the penguins. There is one too many.'), people: [person('William Dyer', 'Ana', 44)], events: diaryEvents() },
  { title: HOUSE, type: 'oneshot', notes: say('Aluguel barato. Ninguém perguntou o motivo.', 'Cheap rent. Nobody asked why.'), people: party() }
]

/** One night of play, with every type of event. */
function diaryEvents() {
  const start = Date.parse('2026-12-12T20:05:00-03:00')
  const [one, two] = ['William Dyer', 'Danforth']
  return [
    [0, 'session_start'], [2, 'track_played', { title: SOUNDS[0][0] }], [9, 'sfx_fired', { title: SOUNDS[7][0] }],
    [16, 'sanity_change', { name: one, from: 62, to: 60 }], [24, 'mythos_level_change', { from: 1, to: 2 }],
    [33, 'push_roll_start'], [34, 'push_roll_success'], [48, 'sanity_change', { name: two, from: 70, to: 64 }],
    [49, 'madness_triggered', { name: two, kind: 'paranoia', rounds: 7 }], [57, 'mythos_level_change', { from: 2, to: 1 }],
    [66, 'scene_started', { name: PORCH }], [83, 'mythos_level_change', { from: 1, to: 3 }], [85, 'mythos_level_change', { event: 'vacuum' }],
    [88, 'sfx_fired', { title: SOUNDS[13][0] }], [92, 'sanity_change', { name: one, from: 60, to: 48 }],
    [93, 'madness_triggered', { name: one, kind: 'flee', rounds: 4 }], [104, 'push_roll_start'], [105, 'push_roll_fail'],
    [112, 'mythos_level_change', { from: 3, to: 2 }], [118, 'sfx_fired', { title: SOUNDS[10][0] }], [126, 'session_end']
  ].map(([minute, event_type, payload]) => ({
    event_type, payload_json: payload ? JSON.stringify(payload) : null, timestamp: new Date(start + minute * 60_000).toISOString()
  }))
}

// ------------------------------------------------------------------ the driver

const dir = createDataDir()
let app
let failures = 0

/** A tone with an uneven volume, so that the waveform looks like a recording. */
function writeSound(path, index, seconds) {
  writeTone(path, { seconds, frequency: 110 + index * 23, sampleRate: 8000 })
  const data = readFileSync(path)
  for (let at = 44; at < data.length; at += 2) {
    const t = (at - 44) / (data.length - 44)
    const shape = Math.abs(Math.sin(17 * t + index) * Math.sin(71 * t) * 0.7 + Math.sin(5 * t + 1) * 0.3)
    data.writeInt16LE(Math.round(data.readInt16LE(at) * shape), at)
  }
  writeFileSync(path, data)
}

async function seed() {
  const files = SOUNDS.map(([title, type, change], i) => {
    const path = join(dir, `sound-${i}.wav`)
    writeSound(path, i, type === 'music' || type === 'ambience' ? 120 : 2.5)
    return { title, type, change, file_path: path.replaceAll('\\', '/') }
  })
  const ids = await app.evaluate(async (files) => {
    const ids = []
    for (const { change, ...file } of files) {
      const { asset } = await window.api.importAsset(file)
      if (Object.keys(change).length > 0) await window.api.updateAsset(asset.id, change)
      ids.push(asset.id)
    }
    return ids
  }, files)
  await giveCovers(app, SOUNDS.flatMap(([, , , cover], i) => (cover ? [[ids[i], cover]] : [])))
  await app.evaluate(async (list, sounds, names) => {
    const layer = ([sound, volume]) => ({ asset_id: sounds[sound], volume, enabled: 1, levels_mask: 7 })
    for (const { title, type, notes, people, events = [] } of list) {
      const { id: investigation_id } = await window.api.createInvestigation({ title, type, notes })
      for (const data of people) await window.api.createInvestigator({ investigation_id, ...data })
      const playlist = await window.api.createPlaylist({ investigation_id, name: names.playlist, mode: 'loop' })
      for (const [position, item] of [0, 1, 2].entries()) await window.api.addPlaylistItem({ playlist_id: playlist.id, asset_id: sounds[item], position })
      await window.api.createScene({
        investigation_id, kind: 'continuous', name: names.rain, music_mode: 'track', playlist_id: null, music_asset_id: sounds[0], music_volume: 0.7, mythos_level: null,
        use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0,
        ambience_layers: [[4, 0.6], [5, 0.4]].map(layer), stings: [[10, 0.7], [11, 1]].map(layer), sting_min_interval_s: 45, sting_max_interval_s: 90, crossfade_ms: 2500
      })
      await window.api.createScene({ investigation_id, name: names.porch, steps: [
        { delay_ms: 0, kind: 'effect', asset_id: sounds[7] }, { delay_ms: 90_000, kind: 'effect', asset_id: sounds[11] },
        { delay_ms: 2500, kind: 'level', level: 2 }, { delay_ms: 4000, kind: 'vacuum_on' }
      ] })
      if (events.length > 0) await window.api.logEvent(events.map((event) => ({ investigation_id, ...event })))
    }
  }, INVESTIGATIONS, ids, { playlist: PLAYLIST, rain: RAIN, porch: PORCH })
}

/** Waits for the transitions to end; the endless ones do not count. */
const settle = async () => {
  await sleep(500)
  await app.evaluate(() => Promise.race([
    Promise.allSettled(document.getAnimations()
      .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .map((animation) => animation.finished)),
    new Promise((resolve) => setTimeout(resolve, 1500))
  ]).then(() => null))
}
const capture = async (path, format = 'webp') => {
  await app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, buttons: 0 })
  await settle()
  const { data } = await app.send('Page.captureScreenshot', { format, ...(format === 'webp' && { quality: 82 }) })
  writeFileSync(path, Buffer.from(data, 'base64'))
}
async function shot(name, run) {
  if (!isWanted(name)) return
  try {
    await app.reload()
    await run()
    await capture(join(out, `${name}.webp`))
    console.log(`${locale}: ${name}`)
  } catch (error) {
    failures++
    console.warn(`${locale}: ${name} FAILED: ${error.message}`)
  }
}

const byId = (id) => waitFor(() => app.evaluate((id) => {
  const node = document.getElementById(id)
  node?.click()
  return node !== null
}, id), `#${id}`)
const toText = (text) => app.evaluate((text) => [...document.querySelectorAll('h2, h3')].find(({ textContent }) => textContent.trim() === text)?.scrollIntoView(), text)
const openInvestigations = async () => {
  await byId('console-investigations')
  await waitFor(() => app.evaluate(() => {
    const frame = document.querySelector('.module-frame')
    return frame !== null && getComputedStyle(frame).opacity === '1'
  }), 'the panel to arrive')
}
const openSession = async (title, tab) => {
  await openInvestigations()
  await app.click(`${L.open} ${title}`)
  await app.waitForText(L.prep)
  await app.click(tab)
  await sleep(600)
}
const openLive = async (title) => {
  await openSession(title, L.live)
  await app.waitForText(L.vacuum)
}
const openLibrary = async () => {
  await byId('console-library')
  await app.waitForText(L.importAs)
}
const key = (letter) => app.press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0))
const playScene = async () => {
  await app.click(RAIN)
  await sleep(1200)
}

/** The phones are not here: what they would say is put in the store. The addresses are invented. */
const openRoom = () => app.evaluate(async () => {
  const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
  const { useWhisperStore } = await import('/src/state/whisper.store.ts')
  const { encodeQr } = await import('/src/shared/qr/qr.ts')
  const { investigators } = useInvestigatorsStore.getState()
  const seats = investigators.map(({ id }, i) => {
    const joinUrl = `http://192.168.0.10:51234/#s=${id}-example`
    return { investigatorId: id, connectedCount: i < 2 ? 1 : 0, isWeak: false, isPlaying: false, routingMode: 'private', joinUrl, qrSvgMatrix: encodeQr(joinUrl) }
  })
  useWhisperStore.setState({ status: {
    state: 'on', failure: null, investigationId: investigators[0].investigation_id, address: '192.168.0.10', port: 51234,
    addresses: [{ address: '192.168.0.10', name: 'Wi-Fi' }], seats, online: []
  } })
})

/** The tension of a scene, frame by frame. */
async function demo() {
  if (!isWanted('demo')) return
  await app.reload()
  await openLive(HOUSE)
  const frames = []
  const frame = async (seconds) => {
    const path = join(dir, `frame-${frames.length}.png`)
    await capture(path, 'png')
    frames.push([path, seconds])
  }
  await frame(1.6)
  await playScene()
  await frame(1.8)
  await key('w')
  await frame(1.6)
  await key('p')
  await frame(1.6)
  for (let i = 0; i < 2; i++) await key('a')
  await key('e')
  await frame(1.8)
  await key('v')
  await frame(2.2)
  const list = join(dir, 'frames.txt')
  const line = (path) => `file '${path.replaceAll('\\', '/')}'`
  writeFileSync(list, [...frames.map(([path, seconds]) => `${line(path)}\nduration ${seconds}`), line(frames.at(-1)[0])].join('\n'))
  const { status, error, stderr } = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'scale=960:-2:flags=lanczos', '-fps_mode', 'vfr',
    '-c:v', 'libwebp_anim', '-quality', '80', '-loop', '0', join(out, 'demo.webp')])
  if (error || status !== 0) {
    failures++
    console.warn(`${locale}: demo FAILED: ${error?.message ?? stderr}`)
  } else console.log(`${locale}: demo`)
}

// ------------------------------------------------------------------------ run

mkdirSync(out, { recursive: true })
let vite
try {
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.evaluate((locale) => window.api.updateSettings({ motion: 'reduced', locale }), locale)
  await app.send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: 1.5 })
  await seed()

  await shot('home', async () => { await sleep(1500) })
  await shot('investigations', openInvestigations)
  await shot('library', openLibrary)
  await shot('library-editor', async () => {
    await openLibrary()
    await app.click(`${L.edit} ${SOUNDS[11][0]}`)
    await sleep(1500)
  })
  await shot('prep-investigators', () => openSession(HARBOR, L.investigators))
  await shot('prep-sounds', () => openSession(HOUSE, L.sounds))
  await shot('prep-playlists', () => openSession(HOUSE, L.playlists))
  await shot('prep-scenes', () => openSession(HOUSE, L.scenes))
  await shot('prep-voice', () => openSession(HOUSE, L.voice))
  await shot('live', async () => {
    await openLive(HOUSE)
    await playScene()
    await key('w')
  })
  await shot('live-bout', async () => {
    await openLive(HARBOR)
    await app.click('Joana Prado')
    await key('w')
  })
  await shot('live-dying', async () => {
    await openLive(HOUSE)
    await app.evaluate(async () => {
      const { useInvestigatorsStore, chosenInvestigator } = await import('/src/state/investigators.store.ts')
      const { id } = chosenInvestigator(useInvestigatorsStore.getState())
      for (const type of ['fell', 'con_passed', 'con_passed']) useInvestigatorsStore.getState().dispatchVital(id, { type })
    })
    await sleep(1000)
  })
  await shot('epilogue', async () => {
    await openSession(HARBOR, L.investigators)
    await app.evaluate(async () => {
      const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
      const { investigators, dispatchSanity } = useInvestigatorsStore.getState()
      dispatchSanity(investigators[0].id, [{ type: 'indefinite_insanity_set' }])
    })
    await app.click(L.epilogue)
    await app.click(L.care)
    await app.evaluate(async () => {
      for (const [index, value] of [[0, 40], [1, 3], [2, 12]]) {
        const input = document.querySelectorAll('.epilogue-die input')[index]
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value))
        input.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    })
    await sleep(500)
  })
  await shot('live-vacuum', async () => {
    await openLive(HOUSE)
    await key('e')
    await key('v')
  })
  await shot('live-chase', async () => {
    await openLive(HOUSE)
    await app.evaluate(() => document.querySelector('[data-station="chase"]').click())
    await key('p')
    for (let i = 0; i < 2; i++) await key('a')
  })
  await shot('headphones', async () => {
    await openSession(HOUSE, L.investigators)
    await openRoom()
    await app.click(`${L.phone} ${FIRST}`)
  })
  await shot('timeline', async () => {
    await openSession(DIARY, L.timeline)
    await app.waitForText(L.exportAll)
  })
  await shot('settings-devices', async () => {
    await byId('console-settings')
    await app.waitForText(L.devices)
    await sleep(500)
    await app.evaluate(async ({ speakers, headset, mic }) => {
      const { useAudioDevicesStore } = await import('/src/audio/audio-devices.store.ts')
      useAudioDevicesStore.setState({ outputs: [{ id: 'speakers', label: speakers }, { id: 'headset', label: headset }], inputs: [{ id: 'mic', label: mic }], tableSinkId: 'speakers', monitorSinkId: 'headset' })
      // This computer does not have them, and the app would say so
      await new Promise((resolve) => setTimeout(resolve, 500))
      useAudioDevicesStore.setState({ isTableLost: false, isMonitorLost: false })
    }, L)
    await toText(L.devices)
  })
  await demo()
} finally {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
}
process.exitCode = failures > 0 ? 1 : 0
