/** Ao Vivo with a full table: everything is in sight, big enough to hit, and nothing moves when the state changes. */
import assert from 'node:assert/strict'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'
import { COVER_LOOKS, giveCovers } from './sample-covers.mjs'

const LOOPS = ['Violoncelo no casarão', 'Valsa para um defunto, pela Orquestra do Hotel Gilman House', 'Cântico dos Profundos', 'Chuva sobre o telhado', 'Vento no sótão', 'Porto de Innsmouth ao amanhecer']
const EFFECTS = ['Tiro', 'Porta rangendo', 'Grito', 'Passos', 'Trovão', 'Vidro quebrando', 'Relógio de pêndulo do corredor batendo a meia-noite', 'Telefone', 'Latido', 'Sino da igreja',
  'Correntes', 'Risada abafada', 'Motor de Ford T', 'Batida na madeira', 'Asas enormes sobre o telhado', 'Gongo', 'Máquina de escrever', 'Galho partindo', 'Água pingando', 'Fósforo aceso']
const PEOPLE = [['Walter Gilman', 90], ['Frank Elwood', 80], ['Joana Prado de Albuquerque e Vasconcelos', 70], ['Padre Iwanicki', 60], ['Joe Mazurewicz', 66], ['Prof. Upham', 49]]
const SCENES = ['A porta do porão', 'O ritual começa quando a última vela se apaga', 'Queda no abismo', 'Brown Jenkin', 'Sinos', 'Emboscada']
const PLAYLISTS = ['Viagem a Innsmouth', 'Noite de tempestade na velha casa', 'Universidade Miskatonic', 'Epílogo']
const SIZES = [[800, 600], [1280, 720], [1920, 1080]]
const MIN_TARGET = 44

let dir, vite, app, refuseSettings
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `cockpit-${name}.png`))
const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
}
const investigators = (change) => app.evaluate(async (change) => {
  const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
  const { investigators, dispatchSanity } = useInvestigatorsStore.getState()
  for (const [index, event] of change) dispatchSanity(investigators[index].id, event)
}, change)
const tension = (...events) => app.evaluate(async (events) => {
  const { useMythosStore } = await import('/src/state/mythos.store.ts')
  events.forEach((event) => useMythosStore.getState().dispatch(event))
  const { level, isVacuum, isPushing, lastPush } = useMythosStore.getState()
  return { level, isVacuum, isPushing, lastPush }
}, events)

/** What is cut, covered, too small or out of the window. The effects may scroll, after the ones with a key. */
const audit = () => app.evaluate((min) => {
  const session = document.querySelector('.feature-session')
  const grid = document.querySelector('.soundboard-grid')
  const name = (node) => (node.getAttribute('aria-label') ?? node.textContent).trim().slice(0, 50)
  // The buttons that share a place with the ones in use are unseen
  const controls = [...session.querySelectorAll('button, input, select')].filter((node) => node.checkVisibility({ visibilityProperty: true }))
  const problems = []
  for (const node of controls) {
    const box = node.getBoundingClientRect()
    if (box.height < min || box.width < min) problems.push(`small: ${name(node)}, ${box.width} x ${box.height}`)
    if (grid.contains(node) && !node.querySelector('kbd')) continue
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (parent !== document.documentElement && getComputedStyle(parent).overflow === 'visible') continue
      const clip = parent.getBoundingClientRect()
      if (box.left < clip.left - 0.5 || box.right > clip.right + 0.5 || box.top < clip.top - 0.5 || box.bottom > clip.bottom + 0.5) {
        problems.push(`cut by .${parent.className}: ${name(node)}`)
      }
    }
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    if (top && !node.contains(top) && !top.closest('label')?.contains(node)) problems.push(`covered: ${name(node)}`)
    if (node instanceof HTMLButtonElement && (node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight)) {
      problems.push(`text out of the button: ${name(node)}, ${node.scrollWidth} x ${node.scrollHeight} in ${node.clientWidth} x ${node.clientHeight}`)
    }
  }
  const { bottom } = grid.getBoundingClientRect()
  const inSight = [...grid.querySelectorAll('button')].filter((node) => node.getBoundingClientRect().bottom <= bottom + 0.5).length
  const panel = document.querySelector('.module-panel')
  if (panel.scrollHeight > panel.clientHeight || panel.scrollWidth > panel.clientWidth) problems.push('the panel scrolls')
  return { problems, controls: controls.length, inSight }
}, MIN_TARGET)

/** Keeps where every control is, to compare later. Each tab of the right station has its own marks. */
const mark = (key = 'all') => app.evaluate((key) => {
  window.marks ??= {}
  window.marks[key] = [...document.querySelectorAll('.feature-session :is(button, input, select)')].filter((node) => node.checkVisibility()).map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { node, name: (node.getAttribute('aria-label') ?? node.textContent).trim(), box: [x, y, width, height].join(' ') }
  })
  return window.marks[key].length
}, key)
const moved = (key = 'all') => app.evaluate((key) => window.marks[key].flatMap(({ node, name, box }) => {
  const { x, y, width, height } = node.getBoundingClientRect()
  const now = [x, y, width, height].join(' ')
  return node.isConnected && now === box ? [] : [`${name}: ${box} -> ${node.isConnected ? now : 'gone'}`]
}), key)

/** The right station of Ao Vivo. */
const STATION = { 'Tensão': 'tension', 'Perseguição': 'chase' }
const openTab = async (name) => {
  await app.evaluate((id) => document.querySelector(`[data-station="${id}"]`).click(), STATION[name])
  await sleep(150)
}
/** What the main process would tell about the bot. Nothing goes out of here. */
const discord = (change) => app.evaluate(async (change) => {
  const { useDiscordStore } = await import('/src/state/discord.store.ts')
  useDiscordStore.setState({ status: { ...useDiscordStore.getInitialState().status, ...change } })
}, change)
const IN_CALL = { state: 'streaming', hasToken: true, current: { guildId: '1', channelId: '2', channelName: 'Sala de voz com um nome bem comprido' } }
const chase = (...events) => app.evaluate(async (events) => {
  const control = await import('/src/features/chase/chase-control.ts')
  const { useChaseStore } = await import('/src/state/chase.store.ts')
  for (const event of events) {
    if (event.type === 'start') control.startChase()
    else if (event.type === 'end') control.endChase(event.outcome)
    else useChaseStore.getState().dispatch(event)
  }
  const { isActive, distance, role, style, round } = useChaseStore.getState()
  return { isActive, distance, role, style, round }
}, events)

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const [i] of [...LOOPS, ...EFFECTS].entries()) writeTone(join(dir, `${i}.wav`), { seconds: 1, amplitude: 0.2, sampleRate: 8000 })
  // While this file exists, the settings cannot be saved, as with a full disk
  refuseSettings = join(dir, 'refuse-settings')
  const preload = join(dir, 'refuse-settings.cjs')
  writeFileSync(preload, `const { existsSync } = require('node:fs')
const { ipcMain } = require('electron')
const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, listener) => handle(channel, channel !== 'settings:update' ? listener : (...args) => {
  if (existsSync(${JSON.stringify(refuseSettings)})) throw new Error('disk full')
  return listener(...args)
})
`)
  app = await launchApp(join(dir, 'data'), { preload })
  const covered = await app.evaluate(async (dir, loops, effects, people, scenes, playlists) => {
    const ids = []
    for (const [i, title] of [...loops, ...effects].entries()) {
      const type = i < 3 ? 'music' : i < loops.length ? 'ambience' : 'sfx'
      const { asset } = await window.api.importAsset({ title, type, file_path: `${dir}/${i}.wav` })
      if (type === 'sfx') await window.api.updateAsset(asset.id, { tags: i % 2 ? ['Casa'] : ['Combate', 'Clima'] })
      ids.push(asset.id)
    }
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'Os Sonhos na Casa da Bruxa', type: 'campaign', notes: '' })
    for (const [character_name, sanity] of people) {
      const mind = { sanity, mythos: 0, dayStart: sanity, dayLoss: 0, phase: { name: 'sane' } }
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
    const steps = [{ delay_ms: 0, kind: 'level', level: 2 }, { delay_ms: 90_000, kind: 'effect', asset_id: ids[6] }]
    for (const name of scenes) await window.api.createScene({ investigation_id, name, steps })
    for (const name of playlists) {
      const { id } = await window.api.createPlaylist({ investigation_id, name, mode: 'loop' })
      await window.api.addPlaylistItem({ playlist_id: id, asset_id: ids[0], position: 0 })
      await window.api.addPlaylistItem({ playlist_id: id, asset_id: ids[3], position: 1 })
    }
    return ids.filter((_, i) => i % 3 !== 2)
  }, dir.replaceAll('\\', '/'), LOOPS, EFFECTS, PEOPLE, SCENES, PLAYLISTS)
  // What is measured below holds with covers and without them
  await giveCovers(app, covered.map((id, i) => [id, COVER_LOOKS[i % COVER_LOOKS.length]]))
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir Os Sonhos na Casa da Bruxa')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Walter Gilman')
  await waitFor(() => app.evaluate(() => document.querySelectorAll('.sfx-button').length === 20 && document.querySelectorAll('.scene-button').length === 6), 'the data')
  await sleep(700)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

for (const [width, height] of SIZES) {
  const size = `${width}x${height}`

  test(`${size}: a full table fits, with targets of ${MIN_TARGET} px`, async () => {
    await setSize(width, height)
    const decks = width === 800 ? ['Cenas', 'Playlists', 'Loops'] : [null]
    for (const deck of decks) {
      if (deck) await app.click(deck, '.deck-tabs')
      const { problems, controls, inSight } = await audit()
      await shot(`${width}-${deck ?? 'all'}`)
      console.log(`  ${deck ?? 'every deck'}: ${controls} controls, ${inSight} effects in sight`)
      assert.deepEqual(problems, [])
      assert.ok(inSight >= (width === 800 ? 9 : 15), `only ${inSight} effects are in sight`)
    }
    if (width === 800) await app.click('Cenas', '.deck-tabs')
  })

  test(`${size}: nothing moves with a bout, the Vácuo, the microphone or an error`, async () => {
    const count = await mark()
    assert.ok(count > 50, `only ${count} controls`)
    const check = async (state) => {
      await sleep(150)
      await shot(`${width}-${state}`)
      assert.deepEqual(await moved(), [], state)
      const { problems } = await audit()
      // A notice lies over the decks, and only there
      const isExpected = (problem) => state === 'error' && problem.startsWith('covered') && [...SCENES, ...PLAYLISTS, ...LOOPS].some((name) => problem.includes(name.slice(0, 20)))
      assert.deepEqual(problems.filter((problem) => !isExpected(problem)), [], state)
    }

    await investigators([[0, { type: 'sanity_lost', amount: 5 }], [1, { type: 'sanity_lost', amount: 5 }]])
    await check('int')
    await investigators([[0, { type: 'int_check_passed', hours: 10 }]])
    await check('bout-due')
    await investigators([[0, { type: 'bout_started', kind: 'psychosomatic_disability', rounds: 10 }]])
    await check('bout')
    await investigators([[0, { type: 'bout_ended' }], [2, { type: 'sanity_lost', amount: 20 }]])
    await app.waitForText('Cicatriz sonora')
    await check('scar')
    await investigators([0, 1, 2, 3, 4, 5].map((index) => [index, { type: 'sanity_corrected', sanity: 5 }]))
    await app.waitForText('no abismo')
    await check('abyss')

    await tension({ type: 'level_set', level: 3 })
    await check('level-3')
    await tension({ type: 'vacuum_started' })
    await app.waitForText('Vácuo ativo')
    await check('vacuum')
    await tension({ type: 'level_set', level: 1 }, { type: 'push_started' })
    await check('push')
    await tension({ type: 'push_ended', result: null })

    await app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.start())
    await app.waitForText('Microfone aberto')
    await check('microphone')
    const microphone = () => app.evaluate(() => {
      const button = document.querySelector('.voice-mic')
      return { background: getComputedStyle(button).backgroundColor, text: button.innerText }
    })
    assert.match((await microphone()).text, /Microfone aberto/)
    // The color arrives with a transition
    await waitFor(async () => (await microphone()).background === 'rgb(184, 50, 31)', 'the color of the open microphone', 2000)
    await app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.stop())

    await app.press('F1', 'F1', 112)
    await app.waitForText('2 de 2')
    await check('scene')
    await app.evaluate(async () => {
      const { useScenePlayer } = await import('/src/features/soundboard/scene-player.ts')
      useScenePlayer.setState({ error: { investigationId: 1, text: () => 'A cena não conseguiu tocar "Porta rangendo". O arquivo pode ter sido movido.' } })
    })
    await app.waitForText('A cena não conseguiu tocar')
    await check('error')
    await app.click('Fechar o recado')
    assert.equal(await app.evaluate(() => document.querySelector('.session-notices')), null)
    await app.press('Escape', 'Escape', 27)
    await app.evaluate(async () => (await import('/src/features/soundboard/scene-player.ts')).useScenePlayer.setState({ error: null }))

    // Back to the start, for the next size
    await investigators(PEOPLE.flatMap(([, sanity], index) => [
      [index, { type: 'int_check_failed' }], [index, { type: 'temporary_insanity_ended' }], [index, { type: 'indefinite_insanity_cured' }], [index, { type: 'sanity_corrected', sanity }]
    ]))
    await tension({ type: 'reset' })
    await sleep(200)
    assert.deepEqual(await moved(), [])
  })
}

for (const [width, height] of SIZES) {
  test(`${width}x${height}: the ring of what plays goes around, and moves nothing`, async () => {
    await setSize(width, height)
    /** The progress of every ring in sight, by the selector of its button. */
    const rings = () => app.evaluate(() => Object.fromEntries(['.sfx-button.is-playing', '.loop-button[aria-pressed="true"]', '.playlist-strip [aria-pressed="true"]'].map((selector) => [
      selector, [...document.querySelectorAll(`${selector} > .playback-ring`)].filter((node) => node.checkVisibility()).map((node) => Number(node.style.getPropertyValue('--progress')))
    ])))
    /** One effect with a cover and one without, a loop of each kind and a playlist. */
    const play = (selector, indexes) => app.evaluate((selector, indexes) => {
      for (const index of indexes) document.querySelectorAll(selector)[index].click()
    }, selector, indexes)
    const decks = { Playlists: ['.playlist-strip button', [0], '.playlist-strip [aria-pressed="true"]'], Loops: ['.loop-button', [4, 5], '.loop-button[aria-pressed="true"]'] }
    for (const [deck, [selector, indexes, on]] of Object.entries(decks)) {
      if (width === 800) await app.click(deck, '.deck-tabs')
      await mark(deck)
      await play(selector, indexes)
      await waitFor(async () => (await rings())[on].length >= indexes.length, `the rings of ${deck}`)
      await play('.sfx-button', [1, 2])
      await waitFor(async () => (await rings())['.sfx-button.is-playing'].length === 2, 'the rings of the effects')
      const seen = []
      for (let i = 0; i < 5; i++) {
        seen.push(await rings())
        await sleep(60)
      }
      await shot(`${width}-ring-${deck}`)
      assert.deepEqual(await moved(deck), [], deck)
      assert.deepEqual((await audit()).problems, [], deck)
      for (const one of [on, '.sfx-button.is-playing']) {
        for (const index of seen[0][one].keys()) {
          assert.ok(new Set(seen.map((state) => state[one][index])).size > 2, `${one} stands still: ${JSON.stringify(seen)}`)
        }
      }
      const shots = seen.map((state) => state['.sfx-button.is-playing'][0]).filter((value) => value !== undefined)
      assert.deepEqual(shots, [...shots].sort((a, b) => a - b), 'an effect only goes forward')
    }
    await app.click('Parar tudo')
    await waitFor(() => app.evaluate(() => !document.querySelector('.playback-ring')), 'the rings to leave')
    if (width === 800) await app.click('Cenas', '.deck-tabs')
  })
}

/** The mix of the table as it is now, and the change asked for. */
const mix = (change) => app.evaluate(async (change) => {
  const { useVolumeStore } = await import('/src/state/volume.store.ts')
  if (change) useVolumeStore.setState(change)
  const { volumes, muted, dialogueMode } = useVolumeStore.getState()
  return { volumes, muted, dialogueMode }
}, change ?? null)
const OPEN_MIX = { volumes: { music: 1, ambience: 1, sfx: 1 }, muted: { music: false, ambience: false, sfx: false }, dialogueMode: false }
const isPanelOpen = () => app.evaluate(() => document.querySelector('.submix-panel').matches(':popover-open'))

for (const [width, height] of [...SIZES, [1024, 768]]) {
  test(`${width}x${height}: the dialogue mode and the submix move nothing, open or closed, in both modes`, async () => {
    await setSize(width, height)
    if (width <= 1200) await app.click('Cenas', '.deck-tabs')
    for (const mode of ['Preparo', 'Ao Vivo']) {
      await app.click(mode, '.session-modes')
      await sleep(400)
      await mark(mode)
      /** The panel lies over the session, and only it does. In Preparo, the lists may scroll. */
      const check = async (state) => {
        await sleep(200)
        await shot(`${width}-mix-${mode === 'Preparo' ? 'prep' : 'live'}-${state}`)
        assert.deepEqual(await moved(mode), [], `${mode}, ${state}`)
        if (mode === 'Ao Vivo') {
          const { problems } = await audit()
          const isOpen = await isPanelOpen()
          assert.deepEqual(problems.filter((problem) => !(isOpen && problem.startsWith('covered'))), [], state)
        }
        const { small, out, covered } = await app.evaluate((min) => {
          const nodes = [...document.querySelectorAll('.session-mix :is(button, input)')].filter((node) => node.checkVisibility())
          const name = (node) => node.getAttribute('aria-label') ?? node.textContent
          const box = (node) => node.getBoundingClientRect()
          return {
            small: nodes.filter((node) => box(node).width < min || box(node).height < min).map(name),
            out: [...nodes, document.querySelector('.submix-panel')].filter((node) => box(node).right > innerWidth || box(node).bottom > innerHeight || box(node).left < 0).map(name),
            covered: nodes.filter((node) => {
              const { x, y, width, height } = box(node)
              return !node.contains(document.elementFromPoint(x + width / 2, y + height / 2))
            }).map(name)
          }
        }, MIN_TARGET)
        assert.deepEqual({ small, out, covered }, { small: [], out: [], covered: [] }, `${mode}, ${state}`)
      }
      await check('closed')
      await app.click('Modo Diálogo', '.session-mix')
      assert.equal((await mix()).dialogueMode, true)
      await check('dialogue')
      await app.click('Submix', '.session-mix')
      assert.equal(await isPanelOpen(), true)
      await check('open-dialogue')
      await app.click('Silenciar o ambiente', '.submix-panel')
      await mix({ volumes: { music: 0.35, ambience: 1, sfx: 0 } })
      await check('open-muted')
      await app.press('Escape', 'Escape', 27)
      assert.equal(await isPanelOpen(), false)
      assert.equal(await app.evaluate(() => document.activeElement.className), 'mix-button mix-open')
      await check('muted')
      await mix({ muted: OPEN_MIX.muted, dialogueMode: false })
      await check('lowered')
      await mix(OPEN_MIX)
      assert.deepEqual(await moved(mode), [])
    }
  })
}

for (const [width, height] of SIZES) {
  test(`${width}x${height}: both tabs of the right station fit, and a chase moves nothing`, async () => {
    await setSize(width, height)
    if (width === 800) await app.click('Cenas', '.deck-tabs')
    for (const name of Object.keys(STATION)) {
      await openTab(name)
      assert.ok(await mark(name) > 50)
    }
    const check = async (state) => {
      for (const name of Object.keys(STATION)) {
        await openTab(name)
        // The colors arrive with a transition
        await sleep(100)
        await shot(`${width}-${STATION[name]}-${state}`)
        assert.deepEqual(await moved(name), [], `${name}, ${state}`)
        assert.deepEqual((await audit()).problems, [], `${name}, ${state}`)
      }
    }
    await check('idle')
    await chase({ type: 'start' })
    for (const distance of [5, 4, 3, 2, 1]) {
      await chase({ type: 'distance_changed', distance })
      await check(`distance-${distance}`)
    }
    await chase({ type: 'role_set', role: 'pursue' }, { type: 'distance_changed', distance: 5 })
    await check('pursue')
    await chase({ type: 'role_set', role: 'flee' })
    for (const style of ['vehicle', 'underground', 'cosmic', 'foot']) {
      await chase({ type: 'style_set', style })
      await check(style)
    }
    await chase({ type: 'obstacle_failed', movesDistance: true })
    await check('failed')
    await chase({ type: 'obstacle_cleared', movesDistance: true })
    await check('cleared')
    for (let i = 0; i < 11; i++) await chase({ type: 'round_advanced' })
    await check('round-12')
    await tension({ type: 'push_started' })
    await check('push')
    await tension({ type: 'push_ended', result: null }, { type: 'vacuum_started' })
    await check('vacuum')
    await tension({ type: 'level_set', level: 3 })
    await check('level-3')
    await app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.start())
    await app.waitForText('Microfone aberto')
    await check('microphone')
    await app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.stop())
    await app.click('Pausar', '.session-header')
    await check('paused')
    await app.click('Retomar', '.session-header')
    await chase({ type: 'end', outcome: 'caught' })
    await check('caught')
    await chase({ type: 'start' })
    await chase({ type: 'end', outcome: 'escaped' })
    await check('escaped')
    await tension({ type: 'reset' })
    await chase({ type: 'reset' })
    await openTab('Tensão')
  })
}

test('800x600: the ladder and the buttons run a chase, and the focus is never lost', async () => {
  await setSize(800, 600)
  await openTab('Perseguição')
  const click = (selector) => app.evaluate((selector) => {
    const node = document.querySelector(selector)
    node.focus()
    node.click()
    return new Promise((resolve) => setTimeout(() => resolve(document.activeElement.dataset.distance ?? document.activeElement.className), 50))
  }, selector)
  // Where the chase will begin, chosen before it
  await click('[data-distance="4"]')
  assert.equal(await click('.chase-start'), '4')
  assert.deepEqual(await chase(), { isActive: true, distance: 4, role: 'flee', style: 'foot', round: 1 })
  assert.equal(await click('.chase-farther'), '5', 'the button turns off at the top')
  assert.equal(await app.evaluate(() => document.querySelector('.chase-farther').disabled), true)
  await click('.chase-closer')
  await click('.chase-round')
  assert.deepEqual(await chase(), { isActive: true, distance: 4, role: 'flee', style: 'foot', round: 2 })
  assert.equal(await click('.chase-escaped'), '3')
  assert.equal((await chase()).isActive, false)

  // A double click on the start must not reach what takes its place
  const point = await app.evaluate(() => {
    const { x, y, width, height } = document.querySelector('.chase-start').getBoundingClientRect()
    return { x: x + width * 0.75, y: y + height / 2 }
  })
  for (const clickCount of [1, 2]) {
    for (const type of ['mousePressed', 'mouseReleased']) await app.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount })
    await sleep(60)
  }
  assert.equal((await chase()).isActive, true)
  await click('.chase-cancel')
  assert.equal((await chase()).isActive, false)
  await chase({ type: 'reset' })
  await tension({ type: 'reset' })
  await openTab('Tensão')
})

test('the keys of the chase work from either tab, and none of them ends it', async () => {
  const press = (key) => app.press(key, `Key${key.toUpperCase()}`, key.toUpperCase().charCodeAt(0))
  await press('a')
  assert.equal((await chase()).distance, 2)
  await press('p')
  await press('d')
  await press('p')
  assert.deepEqual(await chase(), { isActive: true, distance: 3, role: 'flee', style: 'foot', round: 1 })
  await openTab('Perseguição')
  for (const key of ['t', 'g']) await press(key)
  await app.press('Escape', 'Escape', 27)
  assert.equal((await chase()).isActive, true)
  await chase({ type: 'end', outcome: 'aborted' }, { type: 'reset' })
  await openTab('Tensão')
})

test('800x600 in English: both tabs still fit', async () => {
  const language = (locale) => app.evaluate(async (locale) => (await import('/src/state/locale.store.ts')).saveLocale(locale), locale)
  await setSize(800, 600)
  await language('en-US')
  await chase({ type: 'start' })
  for (const name of Object.keys(STATION)) {
    await openTab(name)
    await shot(`800-en-${STATION[name]}`)
    assert.deepEqual((await audit()).problems, [], name)
  }
  await mix({ dialogueMode: true, muted: { ...OPEN_MIX.muted, sfx: true } })
  await app.click('Submix', '.session-mix')
  await sleep(200)
  await shot('800-en-mix')
  assert.deepEqual((await audit()).problems.filter((problem) => !problem.startsWith('covered')), [])
  assert.deepEqual(await app.evaluate(() => [...document.querySelectorAll('.submix-name, .submix-note')].filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.textContent)), [])
  await app.press('Escape', 'Escape', 27)
  await mix(OPEN_MIX)
  await chase({ type: 'end', outcome: 'aborted' })
  await openTab('Perseguição')
  await shot('800-en-chase-idle')
  assert.deepEqual((await audit()).problems, [])
  await language('pt-BR')
  await chase({ type: 'reset' })
  await openTab('Tensão')
})

/** The room as the main process would tell it, with a phone for the chosen investigator or without one. */
const whisperRoom = (connectedCount) => app.evaluate(async (connectedCount) => {
  const { useWhisperStore } = await import('/src/state/whisper.store.ts')
  const { useInvestigatorsStore, chosenInvestigator } = await import('/src/state/investigators.store.ts')
  const state = useInvestigatorsStore.getState()
  const chosen = chosenInvestigator(state).id
  const seats = state.investigators.map(({ id }) => ({
    investigatorId: id, connectedCount: id === chosen ? connectedCount : 0, isWeak: false, isPlaying: false, routingMode: 'private',
    joinUrl: `http://192.168.0.10:4000/s/${id}`, qrSvgMatrix: ['1']
  }))
  useWhisperStore.setState({ status: connectedCount === null
    ? { state: 'off', failure: null, investigationId: null, address: null, port: null, addresses: [], seats: [], online: [] }
    : { state: 'on', failure: null, investigationId: state.investigators[0].investigation_id, address: '192.168.0.10', port: 4000, addresses: [], seats, online: [] } })
}, connectedCount)

for (const [width, height] of SIZES) {
  test(`${width}x${height}: a player of the virtual tabletop that joins or leaves moves nothing`, async () => {
    await setSize(width, height)
    const bridge = (state, isListening) => app.evaluate(async (state, isListening) => {
      const { useVttStore } = await import('/src/state/vtt.store.ts')
      const { useWhisperStore } = await import('/src/state/whisper.store.ts')
      const { useInvestigatorsStore, chosenInvestigator } = await import('/src/state/investigators.store.ts')
      const { id: investigatorId } = chosenInvestigator(useInvestigatorsStore.getState())
      useVttStore.setState(({ status }) => ({ status: { ...status, state } }))
      useWhisperStore.setState(({ status }) => ({ status: { ...status, online: isListening ? [{ investigatorId, isPlaying: false, routingMode: 'private' }] : [] } }))
    }, state, isListening)
    await bridge('waiting', false)
    await sleep(150)
    await mark()
    for (const isListening of [true, false]) {
      await bridge('connected', isListening)
      await sleep(150)
      assert.equal(await app.evaluate(() => document.querySelectorAll('.live-whisper button').length), isListening ? 1 : 0)
      assert.deepEqual(await moved(), [])
      assert.deepEqual((await audit()).problems, [])
    }
    await bridge('off', false)
  })

  test(`${width}x${height}: a phone that joins or leaves moves nothing`, async () => {
    await setSize(width, height)
    if (width === 800) await app.click('Cenas', '.deck-tabs')
    const ear = () => app.evaluate(() => document.querySelectorAll('.live-whisper button').length)
    const check = async (state) => {
      await sleep(150)
      await shot(`${width}-whisper-${state}`)
      assert.deepEqual(await moved(), [], state)
      assert.deepEqual((await audit()).problems, [], state)
    }
    const states = {
      calm: [],
      int: [[0, { type: 'sanity_lost', amount: 5 }]],
      'bout-due': [[0, { type: 'int_check_passed', hours: 10 }]],
      bout: [[0, { type: 'bout_started', kind: 'psychosomatic_disability', rounds: 10 }]]
    }
    await whisperRoom(0)
    for (const [state, events] of Object.entries(states)) {
      await investigators(events)
      await sleep(150)
      await mark()
      await whisperRoom(1)
      assert.equal(await ear(), 1)
      await check(`${state}-connected`)
      await whisperRoom(0)
      assert.equal(await ear(), 0)
      await check(`${state}-left`)
    }

    // Two clicks to the menu, and Esc closes it
    await whisperRoom(1)
    await app.click('Sussurrar para Walter Gilman')
    await app.waitForText('Parar o sussurro')
    await shot(`${width}-whisper-menu`)
    await app.press('Escape', 'Escape', 27)
    assert.equal(await app.evaluate(() => document.querySelector('dialog')), null)

    await whisperRoom(null)
    await investigators([[0, { type: 'bout_ended' }], [0, { type: 'temporary_insanity_ended' }], [0, { type: 'sanity_corrected', sanity: PEOPLE[0][1] }]])
  })
}

test('Ao Vivo has no way out, and a double click on Preparo does not leave', async () => {
  const header = () => app.evaluate(() => [...document.querySelectorAll('.session-header button')].filter((button) => button.checkVisibility()).map((button) => button.innerText.trim()))
  assert.deepEqual(await header(), ['Preparo', 'Ao Vivo', 'Os Sonhos na Casa da Bruxa\nJ', 'Pausar', 'Diálogo\nL', 'Submix'])
  const point = await app.evaluate(() => {
    const { x, y, width, height } = document.querySelector('.session-modes button').getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  })
  await app.clickAt(point)
  await app.clickAt(point)
  await sleep(300)
  assert.deepEqual((await header()).slice(0, 4), ['Preparo', 'Ao Vivo', 'Investigações', 'Menu principal'])
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Walter Gilman')
})

test('the shortcuts work with their deck hidden and the focus in a select', async () => {
  await setSize(800, 600)
  await app.click('Loops', '.deck-tabs')
  const running = () => app.evaluate(async () => (await import('/src/features/soundboard/scene-player.ts')).useScenePlayer.getState().running?.scene.name ?? null)
  await app.evaluate(() => {
    window.fired = []
    const select = document.querySelector('.soundboard-filter')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'tag:Casa')
    select.dispatchEvent(new Event('change', { bubbles: true }))
    select.focus()
  })
  await app.press('F2', 'F2', 113)
  assert.equal(await running(), SCENES[1])
  assert.match(await app.evaluate(() => document.querySelector('.deck-tabs button').getAttribute('aria-label')), /^Cenas, ligado: 2 de 2$/)
  await app.press('Escape', 'Escape', 27)
  assert.equal(await running(), null)
  await app.press('v', 'KeyV', 86)
  assert.equal((await tension()).isVacuum, true)
  await app.press('q', 'KeyQ', 81)
  await app.press('1', 'Digit1', 49)
  await waitFor(() => app.evaluate(() => document.querySelector('.sfx-button').classList.contains('is-playing')), 'the first effect of the tag')
  assert.equal(await app.evaluate(() => document.activeElement.className), 'soundboard-filter')
})

test('R holds the pushed roll, and only then S and F answer', async () => {
  const key = (type, key, code) => app.send('Input.dispatchKeyEvent', { type, key, code: `Key${key.toUpperCase()}`, windowsVirtualKeyCode: code, ...(type === 'keyDown' && { text: key }) })
  await app.press('s', 'KeyS', 83)
  assert.deepEqual(await tension(), { level: 1, isVacuum: false, isPushing: false, lastPush: null })
  for (const [answer, code, result] of [['s', 83, 'success'], ['f', 70, 'fail']]) {
    await key('keyDown', 'r', 82)
    assert.equal((await tension()).isPushing, true)
    await app.press(answer, `Key${answer.toUpperCase()}`, code)
    await key('keyUp', 'r', 82)
    const { isPushing, lastPush } = await tension()
    assert.deepEqual({ isPushing, lastPush }, { isPushing: false, lastPush: result })
  }
  await key('keyDown', 'r', 82)
  await key('keyUp', 'r', 82)
  await app.press('s', 'KeyS', 83)
  assert.equal((await tension()).isPushing, true, 'S without R must not answer')
  await app.click('Desistir da rolagem')
  assert.equal((await tension()).isPushing, false)
})

test('holding Enter or Space on the button holds the pushed roll', async () => {
  for (const [key, code, windowsVirtualKeyCode, text] of [['Enter', 'Enter', 13, '\r'], [' ', 'Space', 32, ' ']]) {
    const send = (type, more) => app.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, ...more })
    await app.evaluate(async () => {
      document.querySelector('.push-hold').focus()
      const { useMythosStore } = await import('/src/state/mythos.store.ts')
      window.pushes = []
      window.stopPushes = useMythosStore.subscribe(({ isPushing }) => window.pushes.push(isPushing))
    })
    await send('keyDown', { text })
    for (let i = 0; i < 5; i++) await send('keyDown', { text, autoRepeat: true })
    assert.equal((await tension()).isPushing, true)
    await send('keyUp')
    assert.deepEqual(await app.evaluate(() => (window.stopPushes(), window.pushes)), [true], code)
    // Another press gives up
    await app.press(key, code, windowsVirtualKeyCode)
    assert.equal((await tension()).isPushing, false)
  }
})

test('choosing a bout does not start it; the button does', async () => {
  const phase = () => app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators[0].mind.phase)
  await app.click('Walter Gilman', '.sanity-list')
  await app.evaluate(() => document.querySelector('.loss-other input').focus())
  await app.send('Input.insertText', { text: '7' })
  await app.press('Enter', 'Enter', 13)
  assert.equal((await phase()).name, 'int_check')
  assert.equal(await app.evaluate(() => document.activeElement.value), '')
  await app.click('INT passou')
  await app.evaluate(() => document.querySelector('.bout-controls select').focus())
  for (let i = 0; i < 3; i++) await app.press('ArrowDown', 'ArrowDown', 40)
  assert.equal((await phase()).name, 'bout_due')
  assert.equal(await app.evaluate(() => document.querySelector('.bout-controls select').value), 'violence')
  await app.click('Iniciar surto')
  const { name, bout } = await phase()
  assert.deepEqual([name, bout.kind], ['bout', 'violence'])
  // The button is gone, and the focus is still in the same area
  assert.equal(await app.evaluate(() => document.activeElement.className), 'bout-controls')
})

test('a double click ends or starts a bout once', async () => {
  const phase = () => app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators[0].mind.phase.name)
  // Where both buttons have been
  const { x, y } = await app.evaluate(() => {
    const { right, y, height } = document.querySelector('.loss-pad .bout-controls').getBoundingClientRect()
    return { x: right - 20, y: y + height / 2 }
  })
  assert.equal(await phase(), 'bout')
  for (const expected of ['latent', 'bout']) {
    for (const clickCount of [1, 2]) {
      for (const type of ['mousePressed', 'mouseReleased']) await app.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount })
      await sleep(60)
    }
    assert.equal(await phase(), expected)
  }
})

test('Preparo shows the vacuum, the level, the chase, the microphone and the call in every tab', async () => {
  await discord(IN_CALL)
  await tension({ type: 'level_set', level: 3 }, { type: 'vacuum_started' })
  await app.evaluate(async () => (await import('/src/audio/VoiceModulator.ts')).VoiceModulator.start())
  await chase({ type: 'start' })
  await app.click('Preparo', '.session-modes')
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    for (const tab of ['Investigadores', 'Sons', 'Playlists', 'Cenas', 'Tensão', 'Voz', 'Dossiê', 'Linha do tempo']) {
      await app.click(tab, '.session-tabs')
      const signals = await app.evaluate(() => [...document.querySelectorAll('.session-signals > *')].map((node) => {
        const box = node.getBoundingClientRect()
        const others = [...document.querySelectorAll('.session-header button, .session-tabs button, .session-group, .master-volume')]
        const isCovered = others.some((other) => {
          const { left, right, top, bottom } = other.getBoundingClientRect()
          return other !== node && box.left < right && left < box.right && box.top < bottom && top < box.bottom
        })
        return !isCovered && box.left >= 0 && box.right <= innerWidth && (node.matches('.signal-discord') ? 'Discord' : node.textContent)
      }))
      assert.deepEqual(signals, ['Vácuo ativo', 'Nível III', 'Perseguição ativa (Dist. 3)', 'Microfone aberto', 'Discord'], `${tab} at ${width}`)
      if (tab === 'Tensão') await shot(`prep-${width}-signals`)
    }
  }
  await chase({ type: 'end', outcome: 'aborted' })
  await discord({})
  await setSize(1280, 720)
  await app.click('Nível III', '.session-signals')
  assert.equal(await app.evaluate(() => document.querySelector('[role=tab][aria-selected=true]').textContent), 'Tensão')
  await app.click('Vácuo ativo', '.session-signals')
  await app.click('Microfone aberto', '.session-signals')
  assert.equal((await tension()).isVacuum, false)
  await waitFor(() => app.evaluate(() => document.querySelectorAll('.session-signals button').length === 1), 'only the level to stay')
  await tension({ type: 'reset' })
})

test('a pushed roll shows in every tab of Preparo, and the signal or "Parar tudo" ends it', async () => {
  for (const button of ['Rolagem ativa', 'Parar tudo']) {
    await app.click('Tensão', '.session-tabs')
    await tension({ type: 'level_set', level: 3 }, { type: 'push_started' })
    await app.click('Investigadores', '.session-tabs')
    assert.deepEqual(await app.evaluate(() => [...document.querySelectorAll('.session-signals button')].map((node) => node.textContent)), ['Rolagem ativa', 'Nível III'])
    await app.click(button)
    assert.deepEqual(await tension(), { level: 3, isVacuum: false, isPushing: false, lastPush: null })
    await waitFor(() => app.evaluate(() => !document.querySelector('.stop-all')), 'the button to go away')
  }
  await tension({ type: 'reset' })
})

test('1280x720: the header of Preparo is one line, and a signal moves nothing', async () => {
  await setSize(1280, 720)
  const height = await app.evaluate(() => document.querySelector('.session-header').getBoundingClientRect().height)
  assert.ok(height < 60, `the header is ${height}px high`)
  await mark()
  await tension({ type: 'level_set', level: 3 }, { type: 'vacuum_started' })
  await app.waitForText('Nível III')
  assert.deepEqual(await moved(), [])
  await discord(IN_CALL)
  await waitFor(() => app.evaluate(() => document.querySelector('.signal-discord') !== null), 'the call')
  assert.deepEqual(await moved(), [])
  await discord({})
  await tension({ type: 'reset' })
})

test('a call that starts, falls and ends moves nothing in Ao Vivo, and only a fall is told', async () => {
  await app.click('Ao Vivo', '.session-modes')
  const notice = () => app.evaluate(() => document.querySelector('.live-decks .session-notices [role=alert]')?.textContent ?? null)
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    await mark()
    await discord(IN_CALL)
    await sleep(100)
    assert.equal(await notice(), null)
    assert.deepEqual(await moved(), [], `in the call at ${width}`)
    await discord({ ...IN_CALL, state: 'reconnecting', isInterrupted: true })
    await waitFor(async () => (await notice())?.includes('A transmissão no Discord caiu'), 'the fall')
    assert.deepEqual(await moved(), [], `the fall at ${width}`)
    await shot(`${width}-discord-lost`)
    await discord({ hasToken: true, state: 'ready', error: 'removed', isInterrupted: true })
    await waitFor(async () => (await notice())?.includes('Alguém tirou o Bot'), 'the end')
    assert.deepEqual(await moved(), [], `the end at ${width}`)
    await discord({})
    await waitFor(async () => (await notice()) === null, 'the notice to go away')
  }
  await app.click('Preparo', '.session-modes')
})

test('1280x720: the playlist that plays shows its whole name', async () => {
  await setSize(1280, 720)
  await app.click('Ao Vivo', '.session-modes')
  await app.click(PLAYLISTS[0], '.playlist-strip')
  await app.waitForText('1 de 2')
  const { cut, out } = await app.evaluate(() => {
    const button = document.querySelector('.playlist-strip [aria-pressed=true]')
    const name = button.querySelector('.strip-name')
    return { cut: name.scrollWidth - name.clientWidth, out: button.getBoundingClientRect().top - name.getBoundingClientRect().top }
  })
  assert.ok(cut <= 0, `the name is cut by ${cut}px`)
  assert.ok(out < 0, `the name starts ${out}px above the button`)
  const title = await app.evaluate(() => document.querySelector('.playlist-strip [aria-pressed=true]').title)
  assert.equal(title, `${PLAYLISTS[0]}, 1 de 2: ${LOOPS[0]}`)
  await app.click(PLAYLISTS[0], '.playlist-strip')
  await app.click('Preparo', '.session-modes')
})

test('Preparo never gets wider than the window, even with long titles', async () => {
  await app.evaluate(async () => {
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    const { assets, updateAsset } = useAudioStore.getState()
    updateAsset(assets.find(({ type }) => type === 'music').id, { title: 'Gravação de campo '.repeat(6) + 'semespaços'.repeat(6) })
  })
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    for (const tab of ['Investigadores', 'Sons', 'Playlists', 'Cenas', 'Tensão', 'Voz', 'Dossiê']) {
      await app.click(tab, '.session-tabs')
      const problems = await app.evaluate(() => {
        const panel = document.querySelector('.session-tabpanel')
        const { right } = panel.getBoundingClientRect()
        const controls = [...panel.querySelectorAll('button, select, input')].filter((node) => node.checkVisibility({ visibilityProperty: true }))
        const boxes = controls.map((node) => node.getBoundingClientRect())
        return [
          ...(panel.scrollWidth > panel.clientWidth ? [`scrolls ${panel.scrollWidth - panel.clientWidth}px`] : []),
          ...controls.flatMap((node, i) => {
            const name = node.getAttribute('aria-label') ?? node.textContent
            const box = boxes[i]
            // Segments share their borders
            const over = boxes.some((other, j) => j > i && !(node.closest('.segments') && node.parentElement === controls[j].parentElement) && box.left < other.right - 0.5 && other.left < box.right - 0.5 && box.top < other.bottom - 0.5 && other.top < box.bottom - 0.5)
            return [
              ...(box.right > right ? [`outside: ${name}`] : []),
              ...(over ? [`overlaps: ${name}`] : []),
              ...(box.width > 0 && box.width < 40 && node.type !== 'checkbox' ? [`narrow: ${name}, ${box.width}`] : [])
            ]
          })
        ]
      })
      await shot(`prep-${width}-${tab}`)
      assert.deepEqual(problems, [], `${tab} at ${width}`)
    }
  }
  await setSize(1280, 720)
})

test('800x600: two sheets fit whole in Preparo', async () => {
  await setSize(800, 600)
  await app.click('Investigadores', '.session-tabs')
  const whole = await app.evaluate(() => {
    const { bottom } = document.querySelector('.session-tabpanel').getBoundingClientRect()
    return [...document.querySelectorAll('.sheet')].filter((sheet) => sheet.getBoundingClientRect().bottom <= bottom).length
  })
  assert.ok(whole >= 2, `${whole} sheets`)
  await setSize(1280, 720)
})

test('the end of the day and a cure ask first', async () => {
  const minds = () => app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators.map(({ mind }) => mind))
  await app.click('Investigadores', '.session-tabs')
  await investigators([[4, { type: 'sanity_lost', amount: 2 }], [5, { type: 'sanity_lost', amount: 30 }], [5, { type: 'bout_started', kind: 'mania', rounds: 1 }], [5, { type: 'bout_ended' }]])
  const before = await minds()
  await app.click('Encerrar o dia de jogo')
  await app.click('Cancelar')
  assert.deepEqual(await minds(), before)
  await app.click('Curar')
  await app.click('Cancelar')
  assert.deepEqual(await minds(), before)

  await app.click('Encerrar o dia de jogo')
  await app.click('Encerrar o dia')
  assert.deepEqual((await minds()).map(({ dayLoss }) => dayLoss), [0, 0, 0, 0, 0, 0])
  await app.click('Curar')
  await app.waitForText('Curar Prof. Upham?')
  await app.click('Curar', 'dialog .actions')
  assert.equal((await minds())[5].phase.name, 'sane')
  await waitFor(() => app.evaluate(() => document.activeElement.classList.contains('bout-controls')), 'the focus to stay in the sheet')
})

test('whoever leaves the game stays chosen, and the next click hurts nobody', async () => {
  const all = () => app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators.map(({ sanity }) => sanity))
  await app.click('Ao Vivo', '.session-modes')
  await app.click('Padre Iwanicki', '.sanity-list')
  await app.evaluate(() => document.querySelector('.loss-other input').focus())
  await app.send('Input.insertText', { text: '99' })
  await app.press('Enter', 'Enter', 13)
  await app.waitForText('Fora de jogo: Padre Iwanicki')
  const after = await all()
  assert.equal(after[3], 0)
  await app.evaluate(() => document.querySelector('.loss-grid button').click())
  assert.deepEqual(await all(), after)
  // Undoing brings this very investigator back, so it stays
  assert.equal(await app.evaluate(() => document.querySelectorAll('.loss-pad button:enabled:not(.undo-loss button)').length), 0)
  assert.deepEqual(app.problems, [])
})

test('800x600: the keyboard shows the whole of a name that its card cuts', async () => {
  await setSize(800, 600)
  await app.click('Ao Vivo', '.session-modes')
  const long = PEOPLE[2][0]
  const tip = () => app.evaluate(() => document.querySelector('.truncation-tip:popover-open')?.textContent ?? null)
  const focus = (name) => app.evaluate((name) => {
    const button = [...document.querySelectorAll('.sanity-pick')].find((node) => node.title.startsWith(name))
    button.focus({ focusVisible: true })
    const box = button.querySelector('.sanity-name')
    return { isCut: box.scrollHeight > box.clientHeight, label: button.getAttribute('aria-label') }
  }, name)
  // A key first, so that the focus that follows is one of the keyboard
  await app.press('Shift', 'ShiftLeft', 16)
  const { isCut, label } = await focus(long)
  assert.ok(isCut, 'the name fits, so this test proves nothing')
  assert.ok(label.startsWith(long))
  assert.equal(await tip(), long)
  await shot('800-name')
  await focus(PEOPLE[0][0])
  assert.equal(await tip(), null)
})

test('800x600: the keyboard shows the track that the playing playlist cuts', async () => {
  await app.click('Playlists', '.deck-tabs')
  const tip = () => app.evaluate(() => document.querySelector('.truncation-tip:popover-open')?.textContent ?? null)
  await app.press('Shift', 'ShiftLeft', 16)
  await app.evaluate(() => document.querySelector('.playlist-strip button').focus({ focusVisible: true }))
  // Pressed from the keyboard, the button gets a track, which is cut
  await app.press('Enter', 'Enter', 13)
  await waitFor(async () => (await tip())?.includes(`1 de 2: ${LOOPS[0]}`), 'the tip with the track')
  assert.ok((await tip()).startsWith(PLAYLISTS[0]))
  await shot('800-track')
  await app.press('Enter', 'Enter', 13)
  await app.evaluate(() => document.activeElement.blur())
})

test('a choice about the ducking that is not saved is told in Ao Vivo', async () => {
  const notice = () => app.evaluate(() => document.querySelector('.live-decks .session-notices [role=alert]')?.textContent ?? null)
  writeFileSync(refuseSettings, '')
  await app.click('Baixar a música quando falo', '.voice-panel')
  await waitFor(async () => (await notice())?.includes('não foi salva'), 'the notice')
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    await shot(`${width}-ducking-unsaved`)
  }
  rmSync(refuseSettings)
  await app.click('Baixar a música quando falo', '.voice-panel')
  await waitFor(async () => (await notice()) === null, 'the notice to go away')
  app.problems.splice(0)
  await setSize(800, 600)
})

test('the pause stops the count of the time, moves nothing and ends with the session', async () => {
  const state = () => app.evaluate(() => document.querySelector('.session-pause')?.textContent ?? null)
  for (const [width, height] of [...SIZES, [1024, 768]]) {
    await setSize(width, height)
    await sleep(200)
    await mark()
    await app.click('Pausar', '.session-header')
    assert.equal(await state(), 'Retomar')
    assert.deepEqual(await moved(), [])
    await shot(`${width}-paused`)
    await app.click('Retomar', '.session-header')
    assert.equal(await state(), 'Pausar')
  }
  await app.click('Pausar', '.session-header')
  await app.click('Preparo', '.session-modes')
  assert.equal(await state(), null)
  await app.click('Ao Vivo', '.session-modes')
  assert.equal(await state(), 'Pausar')
  await app.click('Preparo', '.session-modes')
  await app.click('Linha do tempo', '.session-tabs')
  await app.waitForText('Sessão pausada')
  await app.waitForText('Sessão retomada')
})

test('the two lines of the header of Preparo are aligned at both ends', async () => {
  for (const [width, height] of [[800, 600], [1024, 768], [1280, 720]]) {
    await setSize(width, height)
    await app.click('Investigadores', '.session-tabs')
    for (const state of ['calm', 'signals']) {
      if (state === 'signals') await tension({ type: 'level_set', level: 3 }, { type: 'vacuum_started' })
      await sleep(300)
      await shot(`header-${width}-${state}`)
      const edges = await app.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect()
        return {
          left: [box('.session-modes').left, box('.session-group').left],
          right: [box('.session-mix').right, box('.master-volume').right]
        }
      })
      if (width < 1248) {
        for (const [side, [first, second]] of Object.entries(edges)) {
          assert.ok(Math.abs(first - second) <= 1, `${side} at ${width}: ${first} and ${second}`)
        }
      }
    }
    await tension({ type: 'reset' })
  }
})

test('every peak of the tension has its numeral, and no two numerals touch', async () => {
  await app.evaluate(async () => {
    const { useInvestigationStore } = await import('/src/features/investigations/investigation.store.ts')
    const { id } = useInvestigationStore.getState().activeInvestigation
    // Two hours with short peaks in groups, the way a nervous hand works the meter
    const rows = [[0, 'session_start'], [52, 'session_pause'], [64, 'session_resume'], [120, 'session_end']]
    for (const [i, minute] of [20, 20.6, 21.2, 45, 70, 71.5, 95, 119.4].entries()) {
      const level = i % 4 === 3 ? 2 : 3
      rows.push([minute, 'mythos_level_change', { from: 1, to: level }], [minute + 0.2, 'mythos_level_change', { from: level, to: 1 }])
    }
    const day = Date.UTC(2027, 0, 9, 23)
    await window.api.logEvent(rows.sort(([a], [b]) => a - b).map(([minute, event_type, payload]) => ({
      investigation_id: id, event_type, payload_json: payload ? JSON.stringify(payload) : null,
      timestamp: new Date(day + minute * 60_000).toISOString()
    })))
  })
  await app.click('Sons', '.session-tabs')
  await app.click('Linha do tempo', '.session-tabs')
  await app.waitForText('9 de janeiro')
  await app.waitForText('1 h 48 min de jogo e 12 min de intervalo')
  for (const [width, height] of [[800, 600], [1024, 768], [1280, 720]]) {
    await setSize(width, height)
    await sleep(300)
    const { named, problems } = await app.evaluate(() => {
      const chart = [...document.querySelectorAll('.rhythm')][0]
      chart.scrollIntoView({ block: 'center' })
      const plot = chart.querySelector('.rhythm-levels').getBoundingClientRect()
      const labels = [...chart.querySelectorAll('.rhythm-levels b')].map((node) => ({ text: node.textContent, box: node.getBoundingClientRect() }))
      const count = (numeral) => labels.reduce((sum, { text }) =>
        sum + text.split(' · ').reduce((total, part) => {
          const [word, times] = part.replace('Nível ', '').split(' ×')
          return total + (word === numeral ? Number(times ?? 1) : 0)
        }, 0), 0)
      const problems = labels.flatMap(({ text, box }, i) => [
        ...(box.left < plot.left - 0.5 || box.right > plot.right + 0.5 ? [`outside: ${text}`] : []),
        ...labels.slice(i + 1).filter((other) => box.left < other.box.right && other.box.left < box.right && box.top < other.box.bottom - 1 && other.box.top < box.bottom - 1)
          .map((other) => `${text} over ${other.text}`)
      ])
      return { named: [count('II'), count('III')], problems }
    })
    await shot(`timeline-${width}`)
    assert.deepEqual(problems, [], `at ${width}`)
    assert.deepEqual(named, [2, 6], `at ${width}`)
  }
  assert.deepEqual(app.problems, [])
})
