/**
 * Efeitos Nativos and Efeitos Psicológicos in the real app: the pages, a pack, a file of the
 * Keeper, the stings of a bout, and what the levels sound like with it.
 */
import assert from 'node:assert/strict'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const SHOTS = process.env.E2E_SHOTS
const DRONE = 'mythos.level2_drone'
/** Of the file below, a tone at 0.4: the slot brings it down to an RMS of 0.1, to stay under level 3. */
const DRONE_PEAK = 0.1 * Math.SQRT2
let dir, vite, app, choices

before(async () => {
  dir = createDataDir()
  choices = join(dir, 'choices.json')
  vite = await startVite()
  app = await launchApp(join(dir, 'data'), { openFrom: choices, width: 800, height: 600 })
  await app.click('Liber Azathoth')
  await app.click('Efeitos Nativos')
  await waitFor(() => app.evaluate(() => document.querySelectorAll('.native-list li').length === 14), 'the 14 slots')
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { MythosScheduler } = await import('/src/audio/MythosScheduler.ts')
    const { SessionAudio } = await import('/src/audio/SessionAudio.ts')
    await AudioEngine.resume()
    const { ctx, bus, output } = AudioEngine
    const meters = Object.fromEntries([
      ...Object.entries(MythosScheduler.layers).map(([id, { gain }]) => [id, gain]),
      ...Object.entries(bus), ['output', output]
    ].map(([id, node]) => {
      const meter = new AnalyserNode(ctx, { fftSize: 32768 })
      node.connect(meter)
      return [id, meter]
    }))
    const samples = new Float32Array(32768)
    const calm = { threshold: 'normal', isScarred: false, bouts: new Map(), silentBouts: new Set(), level: 1, isVacuum: false, isPushing: false, lastPush: null }
    window.lab = {
      enter: () => SessionAudio.enter(calm),
      set: (change) => SessionAudio.apply({ ...calm, ...change }),
      leave: () => SessionAudio.leave(),
      /** Loudest sample of the last 0.7 s, after some seconds of the clock of the sound. */
      peaks: async (seconds) => {
        const end = ctx.currentTime + seconds
        while (ctx.currentTime < end) await new Promise((resolve) => setTimeout(resolve, 20))
        return Object.fromEntries(Object.entries(meters).map(([id, meter]) => {
          meter.getFloatTimeDomainData(samples)
          return [id, samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)]
        }))
      }
    }
  })
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

const lab = (method, ...args) => app.evaluate((method, args) => window.lab[method](...args), method, args)
const saved = async (id) => (await app.evaluate(() => window.api.getNativeSounds())).find(({ slot_id }) => slot_id === id)
const row = (id) => `.native-list li[data-slot="${id}"]`
const waitForIn = (selector, text) => waitFor(() => app.evaluate((selector, text) =>
  document.querySelector(selector)?.textContent.replace(/\s+/g, ' ').includes(text), selector, text), `"${text}" in ${selector}`)
async function shots(name) {
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await new Promise((resolve) => setTimeout(resolve, 600))
    const wide = await app.evaluate(() => [...document.querySelectorAll('.module-frame, .native-list, .feature-library > header, dialog[open]')]
      .filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className || node.tagName))
    assert.deepEqual(wide, [], `${name} is wider than ${width}`)
    if (SHOTS) await app.screenshot(join(SHOTS, `${name}-${width}.png`))
  }
  await app.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
}

const focused = () => app.evaluate(() => (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent).trim())
/** From the keyboard, so that what keeps the focus is what a person would lose. */
const pressOn = async (name, within = 'body') => {
  await app.evaluate((name, within) => [...document.querySelectorAll(`${within} button`)].find((node) => node.textContent.trim() === name).focus(), name, within)
  await app.press('Enter', 'Enter', 13)
}

test('nothing is changed before the adjustments are read', async () => {
  const setStatus = (status) => app.evaluate(async (status) => {
    (await import('/src/state/native-sounds.store.ts')).useNativeSoundsStore.setState({ status })
  }, status)
  const disabled = () => app.evaluate((row) => [...document.querySelectorAll(`${row} .native-row input`)].map((input) => input.disabled), row(DRONE))
  await setStatus('loading')
  await waitFor(async () => (await disabled()).join() === 'true,true', 'the volume and the switch to be locked')
  await setStatus('ready')
  await waitFor(async () => (await disabled()).join() === 'false,false', 'them to be free again')
})

test('a sound is heard in its bus, and leaving the page stops it', async () => {
  await shots('native-list')
  await app.click('Ouvir Drone do Presságio (nível II)', row(DRONE))
  const during = await lab('peaks', 2)
  assert.ok(during.sfxBus > 0.05, JSON.stringify(during))
  assert.equal(during.madnessBus, 0)
  assert.equal(during.drone, 0) // the layer of the session is not touched
  await app.click('Parar tudo')
  assert.equal((await lab('peaks', 1.5)).output, 0)
  await app.click('Ouvir Drone do Presságio (nível II)', row(DRONE))
  assert.ok((await lab('peaks', 2)).sfxBus > 0.05)
  await app.click('Biblioteca')
  assert.equal((await lab('peaks', 1.5)).output, 0)
  await app.click('Efeitos Nativos')
})

test('volume, switch and parameters are saved, and one slot goes back to the default', async () => {
  await app.click('Ajustes de Drone do Presságio (nível II)', row(DRONE))
  await shots('native-details')
  for (const label of ['Volume de Drone do Presságio (nível II)', 'Frequência do drone']) {
    await app.evaluate((row, label) => document.querySelector(`${row} input[aria-label="${label}"]`).focus(), row(DRONE), label)
    await app.press('ArrowLeft', 'ArrowLeft', 37)
  }
  await app.click('Drone do Presságio (nível II): ligado', row(DRONE))
  await waitFor(async () => {
    const { volume, enabled, dsp_params } = await saved(DRONE)
    return volume === 0.99 && !enabled && dsp_params.pitch_hz === 37
  }, 'the changes to be saved')
  await waitForIn('.liber-status', '1 de 14 mudados')
  await pressOn('Restaurar padrão', row(DRONE))
  await waitForIn('.liber-status', 'Tudo no padrão')
  assert.equal(await focused(), 'Restaurar padrão')
  assert.deepEqual([(await saved(DRONE)).volume, (await saved(DRONE)).enabled], [1, true])
})

test('a file is imported in the slot, and no layer is left behind with it', async () => {
  writeTone(join(dir, 'Zumbido.wav'), { seconds: 3, frequency: 100, amplitude: 0.4 })
  await app.click('Meu arquivo', row(DRONE))
  await app.chooseFiles(`${row(DRONE)} input[type=file]`, [join(dir, 'Zumbido.wav')])
  await waitForIn(row(DRONE), 'Arquivo: Zumbido')
  await shots('native-file')

  await lab('enter')
  const layers = { 1: [], 2: ['drone'], 3: ['ambience', 'heartbeat'], vacuum: [] }
  for (const path of [[2], [1], [3], ['vacuum'], [1], [3, 2, 3, 2], [3, 1, 3, 1], [1, 3, 'vacuum', 2], [1]]) {
    for (const step of path) {
      await lab('set', step === 'vacuum' ? { level: 3, isVacuum: true } : { level: step })
      await lab('peaks', 0.08)
    }
    await lab('peaks', 4)
    const heard = {}
    for (let i = 0; i < 7; i++) for (const [id, peak] of Object.entries(await lab('peaks', 0.5))) heard[id] = Math.max(heard[id] ?? 0, peak)
    console.log(`  ${path.join(' > ')}: ${Object.entries(heard).map(([id, peak]) => `${id} ${peak.toFixed(4)}`).join(', ')}`)
    const step = path.at(-1)
    for (const id of ['bed', 'drone', 'ambience', 'heartbeat']) {
      if (layers[step].includes(id)) assert.ok(heard[id] > 0.05, `${path}: ${id} is missing`)
      else assert.equal(heard[id], 0, `${path}: ${id} is still there`)
    }
    if (step === 2) assert.ok(Math.abs(heard.drone - DRONE_PEAK) < 0.01, `the file is at ${heard.drone}`)
    if (step === 1) assert.equal(heard.output, 0)
  }
})

test('another file is found with the search, and heard before it is chosen', async () => {
  writeTone(join(dir, 'Gerador.wav'), { seconds: 2, frequency: 90, amplitude: 0.2 })
  await app.evaluate(async (file_path) => {
    await window.api.importAsset({ title: 'Gerador', type: 'ambience', file_path })
    await (await import('/src/state/audio.store.ts')).useAudioStore.getState().loadAssets()
  }, join(dir, 'Gerador.wav'))
  const file = await saved(DRONE)
  const field = (title) => `Arquivo de Drone do Presságio (nível II): ${title}`
  const choose = async (from, to) => {
    await app.click(field(from), row(DRONE))
    await app.fill('dialog[open] input[type=search]', to)
    await waitFor(() => app.evaluate(() => document.querySelectorAll('dialog[open] .sound-row').length === 1), 'the search')
    await app.pickSound(to)
    await waitFor(async () => (await focused()) === field(to), 'the focus on the field')
  }
  // What was being heard stops when the window opens
  await app.click('Ouvir Drone do Presságio (nível II)', row(DRONE))
  await choose('Zumbido', 'Gerador')
  assert.equal(await app.evaluate(async () => (await import('/src/audio/NativeSoundPreview.ts')).NativeSoundPreview.getPlaying()), null)
  await waitFor(async () => (await saved(DRONE)).custom_asset_id !== file.custom_asset_id, 'the other file')
  await choose('Gerador', 'Zumbido')
  await waitFor(async () => (await saved(DRONE)).custom_asset_id === file.custom_asset_id, 'the first file')
})

test('changing the source at level 2 leaves only the new one', async () => {
  await lab('set', { level: 2 })
  await lab('peaks', 3)
  await app.click('Som do app', row(DRONE))
  await lab('peaks', 1.5)
  // 100 Hz is the file: the synthesizer has nothing so pure there
  await waitForIn(`${row(DRONE)} .native-name`, 'Som do app')
  await app.click('Meu arquivo', row(DRONE))
  const both = await lab('peaks', 2)
  assert.ok(Math.abs(both.drone - DRONE_PEAK) < 0.01, `only the file: ${both.drone}`)
  await app.click('Drone do Presságio (nível II): ligado', row(DRONE))
  assert.equal((await lab('peaks', 1.8)).drone, 0)
  await app.click('Drone do Presságio (nível II): ligado', row(DRONE))
  await lab('leave')
  assert.equal((await lab('peaks', 3)).output, 0)
})

test('a pack says what entered, what did not and why, and who made it', async () => {
  const pack = join(dir, 'pacote')
  mkdirSync(pack)
  writeTone(join(pack, 'sino.wav'), { seconds: 2, frequency: 300 })
  writeFileSync(join(pack, 'quebrado.wav'), 'not a sound')
  const credit = { license: 'CC BY 4.0', source_url: 'https://freesound.org/s/1', author: 'Ana' }
  writeFileSync(join(pack, 'manifest.json'), JSON.stringify({
    version: 1, pack_name: 'Noite',
    entries: [
      { slot_id: 'push.fail_impact', file: 'sino.wav', gain_db: -6, ...credit },
      { slot_id: 'push.success_chord', file: 'quebrado.wav', ...credit },
      { slot_id: 'madness.scar_whisper', file: '../Zumbido.wav', ...credit }
    ]
  }))
  writeFileSync(choices, JSON.stringify([join(pack, 'manifest.json')]))
  await pressOn('Importar pacote')
  await waitForIn('dialog[open]', 'Pacote “Noite”')
  // It opens at the top, on what happened, and not on the button at the end
  await waitFor(async () => (await focused()).startsWith('2 sons entraram.'), 'the focus on the summary')
  assert.equal(await app.evaluate(() => document.querySelector('dialog[open]').scrollTop), 0)
  for (const text of ['1 item foi recusado', 'CC BY 4.0', 'Ana', 'https://freesound.org/s/1', 'Continuam com o som do app']) await waitForIn('dialog[open]', text)
  await waitForIn('dialog[open]', 'O arquivo não pôde ser aberto')
  // The pack fills the slots of both tabs, and the summary says where each one is
  await waitForIn('dialog[open]', 'Impacto da falha: sino Efeitos Nativos')
  await waitForIn('dialog[open]', 'Efeitos Psicológicos: ')
  await shots('native-pack')
  await app.click('Fechar')
  await waitFor(async () => (await focused()) === 'Importar pacote', 'the focus back on the button')
  assert.equal(await app.evaluate((row) => document.querySelector(`${row} .native-problem p`).getAttribute('role'), row('push.success_chord')), 'status')
  await waitForIn(row('push.success_chord'), 'Som do app no lugar do arquivo')
  await waitForIn(row('push.fail_impact'), 'Arquivo: ')
  await shots('native-problem')
})

test('the session tells that a file did not open', async () => {
  await app.evaluate(() => window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' }))
  await app.press('Escape', 'Escape', 27)
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await waitForIn('.session-notices', 'não abriu: toca o som do app')
  await shots('native-live-notice')
  await app.click('Preparo', '.session-modes')
  await app.click('Menu principal')
  await app.click('Liber Azathoth')
  await app.click('Efeitos Nativos')
})

const bout = (kind) => `.native-list li[data-bout="${kind}"]`
const config = () => app.evaluate(() => window.api.getPsychologicalConfig())
const stingersOf = async (pool) => (await config()).stingers.filter(({ pool_id }) => pool_id === pool)
const effectOf = async (kind) => (await config()).bouts.find((item) => item.kind === kind)
/** Moves a range from the keyboard, some steps. */
const nudge = async (selector, key, code, times = 1) => {
  await app.evaluate((selector) => document.querySelector(selector).focus(), selector)
  for (let i = 0; i < times; i++) await app.press(key, key, code)
}

test('the tabs are reached with the arrows, and the psychological page has its three groups', async () => {
  await app.evaluate(() => document.querySelector('[role=tab][aria-selected=true]').focus())
  await app.press('ArrowLeft', 'ArrowLeft', 37)
  await waitFor(async () => (await focused()).endsWith('Efeitos Psicológicos'), 'the tab before')
  assert.deepEqual(await app.evaluate(() => [...document.querySelectorAll('.native-list section > h3')].map((node) => node.textContent)),
    ['Choques de perda', 'Limiares de distorção do grupo', 'Surtos da Tabela VII'])
  assert.deepEqual(await app.evaluate(() => [...document.querySelectorAll('[data-bout] .bout-row')].map((node) => node.innerText.split(/\s+/).slice(1, 3).join(' '))),
    ['1 Amnésia', '2 Deficiência', '3 Violência', '4 Paranoia', '5 Pessoa', '6 Desmaio', '7 Fuga', '8 Histeria', '9 Fobia', '10 Mania'])
  // Four tabs, their warnings and the count, in one line
  const lines = await app.evaluate(() => new Set([...document.querySelectorAll('.liber-tabs button')].map((node) => Math.round(node.getBoundingClientRect().top))).size)
  assert.equal(lines, 1)
  await shots('psychological-list')
})

test('many stings enter a bout at once, and each one is changed and removed without losing the focus', async () => {
  const files = ['Grito', 'Riso', 'Unhas'].map((name) => join(dir, `${name}.wav`))
  files.forEach((file, i) => writeTone(file, { seconds: 1 + i / 2, frequency: 300 + i * 50 }))
  await app.click('Ajustes de Fobia', bout('phobia'))
  await waitForIn(bout('phobia'), 'Nenhum ainda: tocam os sons do app.')
  await app.chooseFiles(`${bout('phobia')} .stinger-pool:not(.bout-music) input[type=file]`, files)
  await waitForIn(`${bout('phobia')} .stinger-pool:not(.bout-music) .stinger-status`, '3 stings adicionados.')
  await waitForIn(`${bout('phobia')} .bout-row`, '3 stings')
  await app.chooseFiles(`${bout('phobia')} .stinger-pool:not(.bout-music) input[type=file]`, files.slice(0, 1))
  await waitForIn(`${bout('phobia')} .stinger-pool:not(.bout-music) .stinger-status`, '1 já estava na lista.')
  await shots('psychological-stings')

  await app.click('Riso: ligado', bout('phobia'))
  await nudge(`${bout('phobia')} input[aria-label="Volume de Grito"]`, 'ArrowLeft', 37, 2)
  await waitFor(async () => {
    const [grito, riso] = await stingersOf('phobia')
    return grito.volume === 0.98 && !riso.enabled
  }, 'the changes to be saved')
  await waitForIn(`${bout('phobia')} .bout-row`, '2 de 3 stings ligados')

  // Its only use: the file would be lost, so the app asks
  await app.click('Remover Riso', bout('phobia'))
  await waitForIn('dialog[open]', 'nenhum outro efeito o usa')
  await app.click('Remover som', 'dialog[open]')
  await waitFor(async () => (await focused()) === 'Remover Unhas', 'the focus on the next sting')
  assert.ok(!(await app.evaluate(() => window.api.getAllAssets())).some(({ title }) => title === 'Riso'))

  // From the ones that the app already has. In two places, leaving one needs no question
  await app.click('Ajustes de Trauma', row('psych.loss_major'))
  await app.click('Escolher um som do app para Trauma', row('psych.loss_major'))
  await waitForIn('dialog[open]', 'Sons do app para Trauma')
  await shots('sound-picker')
  await app.fill('dialog[open] input[type=search]', 'unh')
  await waitFor(() => app.evaluate(() => document.querySelectorAll('dialog[open] .sound-row').length === 1), 'the search')
  await app.click('Ouvir Unhas', 'dialog[open]')
  await waitFor(() => app.evaluate(() => document.querySelector('dialog[open] [aria-label="Parar Unhas"]') !== null), 'the preview')
  await app.pickSound('Unhas')
  await waitFor(async () => (await stingersOf('loss_major')).length === 1, 'the sting of the trauma')
  assert.equal(await app.evaluate(async () => (await import('/src/audio/AssetPreview.ts')).AssetPreview.position()), null)
  await waitFor(async () => (await focused()) === 'Escolher um som do app para Trauma', 'the focus back on the button')
  await shots('psychological-shock')
  await app.click('Remover Unhas', row('psych.loss_major'))
  await waitFor(async () => (await stingersOf('loss_major')).length === 0, 'it to leave the trauma')
  await waitFor(async () => (await focused()) === 'Adicionar sting a Trauma', 'the focus on what is left')
  assert.equal((await stingersOf('phobia')).length, 2)
})

test('the music of the tests is found with the search, and can be taken out', async () => {
  const track = 'Música de fundo para teste'
  await app.click(`${track}: Nenhuma`, '.test-track')
  await waitFor(() => app.evaluate(() => document.querySelector('dialog[open] .sound-row') !== null), 'the window')
  await shots('psychological-track-picker')
  // The rules of the page do not reach the window, which opens from inside of it
  const count = await app.evaluate(() => document.querySelector('dialog[open] .hint').getBoundingClientRect().height)
  assert.ok(count < 40, `the count is ${count} px high`)
  await app.pickSound('Gerador')
  await waitFor(async () => (await focused()) === `${track}: Gerador`, 'the music')
  await shots('psychological-track')
  await app.click('Testar sem música', '.test-track')
  await waitFor(async () => (await focused()) === `${track}: Nenhuma`, 'the focus on the empty field')
})

test('the soundtrack of a bout is saved, and the interval never crosses', async () => {
  const range = (label) => `${bout('phobia')} input[aria-label="${label}"]`
  await nudge(range('Volume da trilha'), 'ArrowLeft', 37)
  await nudge(range('Abafamento'), 'Home', 36)
  await nudge(range('Distorção'), 'ArrowRight', 39)
  await nudge(range('No mínimo'), 'End', 35)
  await waitFor(async () => {
    const { level, cutoff_hz, distortion, min_interval_s, max_interval_s } = await effectOf('phobia')
    return level === 0.39 && cutoff_hz === 20_000 && distortion === 0.01 && min_interval_s === 32 && max_interval_s === 32
  }, 'the changes to be saved')
  await waitForIn(bout('phobia'), 'nada cortado')
  await shots('psychological-mix')
})

test('a sting whose file is gone is told in its row and in the tab, and is found from there', async () => {
  renameSync(join(dir, 'Unhas.wav'), join(dir, 'Unhas novas.wav'))
  await app.evaluate(async () => (await import('/src/state/audio.store.ts')).useAudioStore.getState().checkFiles())
  await waitForIn(`${bout('phobia')} .bout-row`, 'Arquivo com problema')
  await waitFor(() => app.evaluate(() => document.querySelector('#liber-tab-psychological .tab-warning') !== null), 'the warning in the tab')
  await shots('psychological-problem')
  writeFileSync(choices, JSON.stringify([join(dir, 'Unhas novas.wav')]))
  await app.click('Localizar arquivo de Unhas', bout('phobia'))
  await waitFor(() => app.evaluate(() => document.querySelector('.stinger-list .native-problem') === null), 'the problem to go away')
  await waitFor(async () => (await focused()) === 'Ouvir Unhas', 'the focus to stay on the sting')
  // The editor of the library opens over the page
  await app.click('Editar Unhas', bout('phobia'))
  await app.waitForText('Usar o áudio inteiro')
  await app.click('Cancelar')
  await waitFor(async () => (await focused()) === 'Editar Unhas', 'the focus back on the button')
})

test('a bout with stings goes back to the default only after a confirmation', async () => {
  await app.click('Restaurar padrão de Fobia', bout('phobia'))
  await waitForIn('dialog[open]', '2 stings saem')
  await shots('psychological-reset')
  await app.click('Cancelar')
  assert.equal((await stingersOf('phobia')).length, 2)
  await app.click('Restaurar padrão de Fobia', bout('phobia'))
  await app.click('Restaurar padrão', 'dialog[open]')
  await waitFor(async () => (await stingersOf('phobia')).length === 0 && (await effectOf('phobia')).level === 0.4, 'the defaults')
  await waitFor(async () => (await focused()) === 'Restaurar padrão de Fobia', 'the focus to stay')
  // The slot of the bout is reset by its own page, and not by the one of the native sounds
  await app.evaluate(() => window.api.updateNativeSound('madness.phobia_sting', { volume: 0.5 }))
  await app.click('Efeitos Nativos')
})

test('everything goes back to the default only after a confirmation', async () => {
  await app.click('Restaurar todos')
  await waitForIn('dialog[open]', 'Restaurar todos os efeitos nativos?')
  await shots('native-reset')
  await app.click('Cancelar')
  assert.equal((await saved(DRONE)).mode, 'custom')
  await pressOn('Restaurar todos')
  await waitForIn('dialog[open]', 'Restaurar todos os efeitos nativos?')
  await pressOn('Restaurar todos', 'dialog[open]')
  await waitForIn('.liber-status', 'Tudo no padrão')
  await waitFor(async () => (await focused()) === 'Restaurar todos', 'the focus to stay on the button, now off')
  assert.equal((await saved(DRONE)).mode, 'synthetic')
  assert.equal((await saved('madness.phobia_sting')).volume, 0.5, 'a slot of the other tab')
  await app.click('Biblioteca')
  await shots('native-library')
  // The broken file is told to the Keeper. The session also tried to have it ready
  assert.deepEqual(app.problems.filter((text) => !/cannot be used|could not preload asset 3 /.test(text)), [])
})
