/** Private whispers, with the phone of a player in another process: the link, the bout only in the headphones, and the table as a net. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'
import { openPhone } from './phone.mjs'

const SECRETS = ['O morto no porão', 'Carta do Guardião', 'Grito do porão', 'Irene Castro', 'A Casa Corbitt']
const TENSION_FADE_MS = 1700
let dir, vite, app, phone, link

const shot = (name, of = app) => process.env.E2E_SHOTS && of.screenshot(join(process.env.E2E_SHOTS, `whispers-${name}.png`))
const room = () => app.evaluate(async () => (await import('/src/state/whisper.store.ts')).useWhisperStore.getState().status)
const phones = async () => (await room()).seats[0]?.connectedCount
const sanity = (id, ...events) => app.evaluate(async (id, events) => {
  const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
  for (const event of events) useInvestigatorsStore.getState().dispatchSanity(id, event)
}, id, events)
/** The loudest that the stings of the table were since the last call. The deformation of the music is not in it. */
const tablePeak = () => app.evaluate(() => {
  const { tablePeak } = window
  window.tablePeak = 0
  return tablePeak
})
/** What the table hears for 0.8 s, from now on. */
const listenAtTable = async () => {
  await sleep(800)
  await tablePeak()
  await sleep(800)
  return tablePeak()
}
/**
 * The loss and the wait for the bout are heard by the whole table, and only the bout itself is private.
 * So the shock is cut first, and the measure waits until the tension, which ends with the bout, is gone.
 */
const startBout = async (id) => {
  await sanity(id, { type: 'sanity_lost', amount: 5 }, { type: 'int_check_passed', hours: 5 })
  await app.evaluate(async () => (await import('/src/audio/ShockSounds.ts')).ShockSounds.cut())
  await sanity(id, { type: 'bout_started', kind: 'phobia', rounds: 5 })
  await sleep(TENSION_FADE_MS)
}
const endBout = (id) => sanity(id, { type: 'bout_ended' }, { type: 'temporary_insanity_ended' }, { type: 'sanity_corrected', sanity: 60 })
const phoneIsHeard = () => waitFor(async () => (await phone.peak()) > 0.01, 'the sound in the phone', 5000)
const places = () => app.evaluate(() => {
  const panel = document.querySelector('.module-panel')
  return {
    scrolls: panel.scrollHeight > panel.clientHeight || document.documentElement.scrollHeight > innerHeight,
    boxes: [...document.querySelectorAll('.feature-session :is(button, input, select)')].filter((node) => !node.closest('.live-whisper')).map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return `${node.textContent} ${x} ${y} ${width} ${height}`
    })
  }
})

before(async () => {
  // Whatever networks this computer has, the test stays inside it
  process.env.TENEBRISONA_WHISPER_ADDRESS = '127.0.0.1'
  dir = createDataDir()
  vite = await startVite()
  const file = join(dir, 'Grito do porão.wav')
  writeTone(file, { seconds: 3, frequency: 500 })
  writeTone(join(dir, 'Choro na parede.wav'), { seconds: 3, frequency: 600 })
  const native = join(dir, 'native')
  mkdirSync(join(native, 'stingers'), { recursive: true })
  writeTone(join(native, 'stingers', 'mania_01.ogg'), { seconds: 2, frequency: 700 })
  writeTone(join(native, 'stingers', 'mania_02.ogg'), { seconds: 2, frequency: 900 })
  process.env.TENEBRISONA_NATIVE_SOUNDS = native
  app = await launchApp(join(dir, 'data')).finally(() => delete process.env.TENEBRISONA_NATIVE_SOUNDS)
  await app.evaluate(async (file) => {
    const { asset } = await window.api.importAsset({ file_path: file, title: 'Grito do porão', type: 'sfx' })
    await window.api.updateAsset(asset.id, { favorite: 1 })
    await window.api.importAsset({ file_path: file.replace('Grito do porão', 'Choro na parede'), title: 'Choro na parede', type: 'sfx' })
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: 'O morto no porão. Carta do Guardião.' })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    for (const character_name of ['Harvey Walters', 'Irene Castro']) {
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
  }, file.replaceAll('\\', '/'))
  await app.reload()
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const ear = new AnalyserNode(AudioEngine.ctx, { fftSize: 32_768 })
    AudioEngine.bus.madnessBus.connect(ear)
    const samples = new Float32Array(ear.fftSize)
    window.tablePeak = 0
    setInterval(() => {
      ear.getFloatTimeDomainData(samples)
      window.tablePeak = samples.reduce((max, x) => Math.max(max, Math.abs(x)), window.tablePeak)
    }, 200)
  })
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
})
after(async () => {
  await phone?.kill()
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('the room opens only when asked, and the phone joins with one touch', async () => {
  assert.equal((await room()).state, 'off')
  await app.click('Investigadores', '.session-tabs')
  await app.click('Abrir Fones da Mesa')
  await app.waitForText('Sem fone')
  await app.click('Tomo de Harvey Walters')
  link = await app.evaluate(() => document.querySelector('.seat-link').textContent)
  assert.match(link, /^http:\/\/127\.0\.0\.1:\d+\/s\/[\w-]{32}$/)
  await shot('qr')

  phone = await openPhone(link)
  await phone.waitForState('idle')
  assert.equal(await phones(), 0)
  await shot('phone-idle', phone)
  await phone.tapConnect()
  await phone.waitForState('connected')
  await waitFor(async () => (await phones()) === 1, 'the seat to be taken')
  await shot('phone-connected', phone)

  await app.click('Testar fone')
  await app.waitForText('O fone tocou o teste')
  await phoneIsHeard()
  await app.click('Fechar', '.seat-modal')
})

test('the phone knows the name of its investigator, and nothing else', async () => {
  const page = await (await fetch(link)).text()
  assert.ok(page.includes('Harvey Walters'))
  for (const secret of SECRETS) assert.ok(!page.includes(secret), secret)
  const { origin } = new URL(link)
  for (const path of ['/', '/s/', '/whisper-media/', '/whisper-media/1', '/s/../../etc/passwd', '/api/v1/status']) {
    const answer = await fetch(origin + path)
    assert.equal(answer.status, 404, path)
    for (const secret of SECRETS) assert.ok(!(await answer.clone().text()).includes(secret))
  }
})

/** A touch on the button of the page with this text. */
const tap = (text) => waitFor(() => phone.evaluate((text) => {
  const button = [...document.querySelectorAll('.page button')].find((node) => node.textContent === text && !node.disabled && node.checkVisibility())
  button?.click()
  return button !== undefined
}, text), `"${text}" in the phone`)
const pageHas = (text) => waitFor(() => phone.evaluate((text) => document.getElementById('page').innerText.includes(text), text), `"${text}" in the page`)
const sanityOf = (id) => app.evaluate(async (id) =>
  (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators.find((one) => one.id === id).sanity, id)

test('the player changes the Sanity of their own investigator, and the Keeper sees it', async () => {
  await pageHas('Ana')
  await tap('Perdi Sanidade')
  await tap('+')
  await shot('phone-losing', phone)
  await tap('Perder 2 pontos')
  await waitFor(async () => (await sanityOf(1)) === 58, 'the loss')
  assert.equal(await sanityOf(2), 60)
  await app.waitForText('Harvey Walters: −2 de Sanidade, pelo celular')
  await waitFor(() => phone.evaluate(() => document.getElementById('sanity').textContent === '58'), 'the new number in the page')
  await tap('Recuperei')
  await tap('+')
  await tap('Recuperar 2 pontos')
  await waitFor(async () => (await sanityOf(1)) === 60, 'the gain')

  await app.evaluate(() => document.querySelector('.whisper-players-edit input').click())
  await waitFor(() => phone.evaluate(() => document.getElementById('deed').hidden), 'the buttons to leave the page')
  await app.evaluate(() => document.querySelector('.whisper-players-edit input').click())
  await waitFor(() => phone.evaluate(() => !document.getElementById('deed').hidden), 'the buttons to come back')

  await tap('Perdi Sanidade')
  for (let points = 1; points < 5; points += 1) await tap('+')
  await tap('Perder 5 pontos')
  await tap('Falhei em INT')
  await app.waitForText('Harvey Walters falhou em INT, pelo celular: sem surto')
  if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, 'phone-news-int.png'))
  // The whole mind goes back, with the loss of the day that the next tests would hear
  await app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().undoLastLoss())
  await waitFor(async () => (await sanityOf(1)) === 60, 'the 5 points back')
})

test('who is away tonight reads and writes in the phone, and changes nothing', async () => {
  const setPresent = (isPresent) => app.evaluate(async (isPresent) =>
    (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().setInSession(1, isPresent), isPresent)
  await setPresent(false)
  await waitFor(() => phone.evaluate(() => document.getElementById('deed').hidden), 'the buttons to leave the page')
  await pageHas('Ana')
  await setPresent(true)
  await waitFor(() => phone.evaluate(() => !document.getElementById('deed').hidden), 'the buttons to come back')
})

test('letters go both ways', async () => {
  await app.click('Sussurrar para Harvey Walters')
  await app.evaluate(() => document.querySelector('.whisper-letter input').focus())
  await app.send('Input.insertText', { text: 'O retrato piscou.' })
  await app.click('Escrever', '.whisper-letter')
  await app.waitForText('Está na página.')
  await app.press('Escape', 'Escape', 27)
  await pageHas('O retrato piscou.')
  await sleep(1500)
  await shot('phone-letter', phone)
  await phone.evaluate(() => {
    document.getElementById('message').value = 'Eu não conto aos outros.'
    document.getElementById('write').requestSubmit()
  })
  await app.waitForText('Eu não conto aos outros.')
  await pageHas('O Guardião recebeu.')
  await shot('news')
  // The cards of the Sanity leave by themselves, and the letter waits
  await waitFor(() => app.evaluate(() => {
    const button = [...document.querySelectorAll('.phone-news button')].find((node) => node.textContent === 'Guardar')
    button?.click()
    return button === undefined
  }), 'the news to be put away')
  await tap('Apagar a tinta')
  await waitFor(() => phone.evaluate(() => document.getElementById('letter').hidden), 'the ink to fade')
})

test('a private bout is heard only in the headphones', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Harvey Walters')
  await startBout(1)
  assert.equal(await listenAtTable(), 0)
  // At the same time, and not after it
  await phoneIsHeard()
  await endBout(1)
  await waitFor(async () => (await phone.peak()) < 0.001, 'the phone to be quiet')
})

test('each bout has its own effect in the page, and takes it away when it ends', async () => {
  const { BOUT_KINDS } = await app.evaluate(() => import('/src/shared/types/sanity.types.ts').then(({ BOUT_KINDS }) => ({ BOUT_KINDS })))
  const omen = () => phone.evaluate(() => document.querySelector('[data-omen]')?.dataset.omen ?? null)
  const name = await phone.evaluate(() => document.querySelector('h1').textContent)
  const seen = []
  for (const kind of BOUT_KINDS) {
    await sanity(1, { type: 'sanity_lost', amount: 5 }, { type: 'int_check_passed', hours: 5 }, { type: 'bout_started', kind, rounds: 5 })
    seen.push(await waitFor(omen, `the effect of ${kind}`))
    await sleep(250)
    await endBout(1)
    await waitFor(async () => (await omen()) === null, `the effect of ${kind} to leave`)
  }
  assert.equal(new Set(seen).size, 10)
  await waitFor(() => phone.evaluate((name) => document.querySelector('h1').textContent === name, name), 'the name to come back whole')
  assert.deepEqual(phone.problems, [])
  await waitFor(async () => (await phone.peak()) < 0.001, 'the phone to be quiet')
})

test('with the screen off, the phone stays connected, awake and heard', async () => {
  await phone.setScreen(false)
  // Longer than what the app waits for a page that sleeps, and nothing plays meanwhile
  await sleep(12_000)
  assert.equal(await phone.isAudible(), true)
  assert.equal(await phone.state(), 'connected')
  assert.deepEqual((await room()).seats.map(({ connectedCount, isWeak }) => [connectedCount, isWeak]), [[1, false], [0, false]])
  await startBout(1)
  assert.equal(await listenAtTable(), 0)
  await phoneIsHeard()
  await endBout(1)
  await waitFor(async () => (await phone.peak()) < 0.001, 'the phone to be quiet')
  await phone.setScreen(true)
})

test('a page that the phone froze leaves the seat, and comes back with it', async () => {
  await phone.setFrozen(true)
  await waitFor(async () => (await phones()) === 0, 'the seat to be empty', 12_000)
  await phone.setFrozen(false)
  await waitFor(async () => (await phones()) === 1, 'the seat to be taken', 8000)
  await phone.waitForState('connected')
})

test('pausing in the lock screen gives the sounds to the table, and playing takes them back', async () => {
  const touch = (action) => phone.evaluate((action) => window.lockScreen[action](), action)
  await touch('pause')
  await phone.waitForState('blocked')
  await waitFor(async () => (await phones()) === 0, 'the seat to be empty')
  await touch('play')
  await phone.waitForState('connected')
  await waitFor(async () => (await phones()) === 1, 'the seat to be taken')
})

test('without a phone of their own, another investigator is heard at the table', async () => {
  await startBout(2)
  assert.ok((await listenAtTable()) > 0.01)
  assert.ok((await phone.peak()) < 0.001)
  await endBout(2)
})

test('a file of the Liber goes by a ticket that works once', async () => {
  await sleep(2500)
  const before = phone.requests.length
  await app.click('Sussurrar para Harvey Walters')
  await shot('menu')
  await app.click('Grito do porão')
  await app.waitForText('Tocando em particular: Grito do porão')
  await phoneIsHeard()
  assert.equal(await listenAtTable(), 0)
  const media = phone.requests.slice(before).filter((url) => url.includes('/whisper-media/'))
  assert.equal(media.length, 1)
  for (const secret of ['Grito', '.wav', dir]) assert.ok(!decodeURIComponent(media[0]).includes(secret))
  const token = new URL(link).pathname.split('/')[2]
  assert.equal((await fetch(media[0], { headers: { Authorization: `Bearer ${token}` } })).status, 404)

  // Any other sound of the Liber, without a preview that the table would hear
  await app.click('Parar o sussurro')
  await waitFor(async () => (await phone.peak()) < 0.001, 'the phone to stop')
  await app.click('Escolher outro som')
  await app.waitForText('Sem prévia aqui')
  await shot('other-sound')
  assert.equal(await app.evaluate(() => document.querySelector('.sound-row .is-icon')), null)
  assert.ok(await app.evaluate(() => document.querySelector('.sound-row-pick').offsetWidth > 300), 'the name of the sound has no room')
  await app.pickSound('Choro na parede')
  await app.waitForText('Tocando em particular: Choro na parede')
  await phoneIsHeard()
  assert.equal(await listenAtTable(), 0)
  await app.press('Escape', 'Escape', 27)
  await waitFor(() => app.evaluate(() => document.querySelector('dialog[open]') === null), 'the menu to close')
  await waitFor(async () => !(await app.evaluate(() => document.body.innerText.includes('Parar tudo'))), 'the button to leave with the sound', 8000)
})

/** What the page of the app would send, without the menu. */
const send = (cue) => app.evaluate(async (cue) => (await import('/src/state/whisper.store.ts')).sendWhisper(1, cue), cue)
/** The strongest frequency in the phone, in Hz. */
const pitchInPhone = () => phone.evaluate(() => {
  const { ear } = window
  const bins = new Float32Array(ear.frequencyBinCount)
  ear.getFloatFrequencyData(bins)
  return (bins.indexOf(Math.max(...bins)) * ear.context.sampleRate) / ear.fftSize
})

test('"Parar tudo" is on the screen while only a phone plays, and silences it', async () => {
  const isShown = () => app.evaluate(() => document.body.innerText.includes('Parar tudo'))
  assert.equal(await isShown(), false)
  await send({ kind: 'bout', bout: 'mania', seconds: 30 })
  await phoneIsHeard()
  await waitFor(isShown, 'the button')
  assert.equal(await listenAtTable(), 0)
  await app.click('Parar tudo')
  await waitFor(async () => (await phone.peak()) < 0.001, 'the phone to stop')
  await waitFor(async () => !(await isShown()), 'the button to leave')
})

test('the phone plays a file as the app does: its speed, its draw and its room', async () => {
  await app.evaluate(() => window.api.updateAsset(1, { pitch_semitones: 12, pitch_jitter_cents: 100, room_mix: 0.5, vintage: 0.5, pan: 0.3 }))
  const { cueId } = await send({ kind: 'asset', assetId: 1, draw: { pitch: 1, volume: 0, pan: 0 } })
  assert.ok(cueId)
  await sleep(900)
  const pitch = await pitchInPhone()
  assert.ok(Math.abs(pitch / (500 * 2 ** (13 / 12)) - 1) < 0.01, `${pitch} Hz`)
  // The file is over at 1.4 s, and the room is not
  await sleep(1300)
  assert.ok((await phone.peak()) > 0.001, 'the room ends with the file')
  await waitFor(async () => (await phone.peak()) < 0.0005, 'the room to end', 4000)
  await waitFor(async () => !(await room()).seats[0].isPlaying, 'the phone to say so')
  await app.evaluate(() => window.api.updateAsset(1, { pitch_semitones: 0, pitch_jitter_cents: 0, room_mix: 0, vintage: 0, pan: 0 }))
})

test('a sting of the app goes to the phone, which makes its own burst when it cannot read it', async () => {
  const before = phone.requests.length
  const media = () => phone.requests.slice(before).filter((url) => url.includes('/whisper-media/'))
  await send({ kind: 'app_stinger', stingerId: 'mania_01', seconds: 6 })
  await sleep(900)
  const pitch = await pitchInPhone()
  assert.ok(Math.abs(pitch - 700) < 5, `${pitch} Hz`)
  assert.equal(media().length, 1)
  assert.ok(!decodeURIComponent(media()[0]).includes('mania'))
  await waitFor(async () => (await phone.peak()) < 0.001, 'the sting to end', 5000)

  // As for a phone without the format of the file
  writeFileSync(join(dir, 'native', 'stingers', 'mania_02.ogg'), 'not a sound')
  const { cueId } = await send({ kind: 'app_stinger', stingerId: 'mania_02', seconds: 6 })
  assert.ok(cueId, 'the table would play it')
  assert.equal(media().length, 2)
  await phoneIsHeard()
  assert.equal(await listenAtTable(), 0)
  await app.evaluate(async () => (await import('/src/features/session/stop-everything.ts')).stopEverything())
  await waitFor(async () => (await phone.peak()) < 0.001, 'the phone to stop')
})

test('a phone that dies in the middle gives the sting back to the table, and moves nothing', async () => {
  await startBout(1)
  assert.equal(await listenAtTable(), 0)
  await phoneIsHeard()
  const before = await places()
  assert.equal(before.scrolls, false)
  await phone.kill()
  phone = null
  await waitFor(async () => (await tablePeak()) > 0.01, 'the table to take over', 7000)
  await waitFor(async () => (await phones()) === 0, 'the seat to be empty')
  assert.deepEqual(await places(), before)
  await endBout(1)
  await sleep(300)
})

for (const [width, height] of [[800, 600], [1280, 720]]) {
  test(`${width}x${height}: a real phone comes and goes without a shift`, async () => {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(500)
    const alone = await places()
    assert.equal(alone.scrolls, false)
    phone = await openPhone(link)
    await phone.tapConnect()
    await waitFor(async () => (await phones()) === 1, 'the phone')
    await sleep(200)
    assert.deepEqual(await places(), alone)
    await shot(`live-${width}`)
    await phone.evaluate(() => {
      document.getElementById('message').value = 'Eu não conto aos outros.'
      document.getElementById('write').requestSubmit()
    })
    await app.waitForText('Eu não conto aos outros.')
    // Over the stage, and never over what the Keeper reaches for in a hurry
    const covered = await app.evaluate(() => {
      const card = document.querySelector('.phone-news').getBoundingClientRect()
      return [...document.querySelectorAll('.loss-pad button, .session-tension button')].filter((node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect()
        return left < card.right && right > card.left && top < card.bottom && bottom > card.top
      }).map((node) => node.textContent)
    })
    assert.deepEqual(covered, [])
    await shot(`letter-${width}`)
    await app.click('Guardar')
    await phone.kill()
    phone = null
    await waitFor(async () => (await phones()) === 0, 'the phone to leave')
    await sleep(200)
    assert.deepEqual(await places(), alone)
  })
}

test('a new link ends the old one, and closing the room ends them all', async () => {
  phone = await openPhone(link)
  await phone.tapConnect()
  await phone.waitForState('connected')
  await app.evaluate(async () => (await import('/src/state/whisper.store.ts')).useWhisperStore.getState().renewSeat(1))
  await phone.waitForState('revoked')
  assert.equal((await fetch(link)).status, 404)
  const { joinUrl } = (await room()).seats[0]
  assert.notEqual(joinUrl, link)
  assert.equal((await fetch(joinUrl)).status, 200)

  // Leaving the investigation is enough: from the list, there is no button for its room
  await app.click('Preparo', '.session-modes')
  await app.click('Investigações', '.session-header')
  await waitFor(async () => (await room()).state === 'off', 'the room to close')
  await assert.rejects(fetch(joinUrl))
  assert.deepEqual(phone.problems, [])
  assert.deepEqual(app.problems, [])
})
