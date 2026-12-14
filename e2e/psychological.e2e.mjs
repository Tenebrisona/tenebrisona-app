/** Losses of Sanity and bouts of madness, from the clicks of the Keeper to the speakers. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const [HARVEY, JOANA] = ['Harvey Walters', 'Joana Prado']
/** The files of the pools are told apart by their note. */
const VIOLENCE = [600, 900, 1300]
const PARANOIA = 2000
const MUSIC = 3100

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const frequency of [...VIOLENCE, PARANOIA]) writeTone(join(dir, `${frequency}.wav`), { seconds: 1.5, frequency, amplitude: 0.3 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir, people, pools) => {
    for (const [kind, notes] of pools) {
      for (const note of notes) {
        const { asset } = await window.api.importAsset({ title: `Nota ${note}`, type: 'sfx', file_path: `${dir}/${note}.wav` })
        await window.api.addStinger(kind, asset.id)
      }
      await window.api.updateBoutEffect(kind, { min_interval_s: 5, max_interval_s: 5 })
    }
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    const mind = { sanity: 80, mythos: 0, dayStart: 80, dayLoss: 0, phase: { name: 'sane' } }
    for (const character_name of people) {
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
  }, dir.replaceAll('\\', '/'), [HARVEY, JOANA], [['violence', VIOLENCE], ['paranoia', [PARANOIA]]])
  await app.reload()
  await app.evaluate(async (music, notes) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { ctx, bus } = AudioEngine
    await AudioEngine.resume()
    const tone = new OscillatorNode(ctx, { frequency: music })
    tone.connect(new GainNode(ctx, { gain: 0.1 })).connect(bus.ambientBus)
    tone.start()
    const meter = (from) => {
      const analyser = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 })
      from.connect(analyser)
      return analyser
    }
    const madness = meter(bus.madnessBus)
    const master = meter(bus.masterOutput)
    /** A blow moves around the head: the sum of both ears would lose the notes that reach them out of step. */
    const sides = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
    bus.madnessBus.connect(sides)
    const ears = [0, 1].map((side) => {
      const ear = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 })
      sides.connect(ear, side)
      return ear
    })
    const spectra = ears.map((ear) => new Float32Array(ear.frequencyBinCount))
    const samples = new Float32Array(2048)
    const bins = new Float32Array(madness.frequencyBinCount)
    const loudest = () => {
      madness.getFloatTimeDomainData(samples)
      return samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
    }
    const binOf = (frequency) => Math.round((frequency * 2048) / ctx.sampleRate)
    /** Only its own band, which the notes of the pools do not reach. Wide enough for a tone that drifts. */
    const musicLevel = () => {
      master.getFloatFrequencyData(bins)
      return 10 ** (Math.max(...bins.subarray(binOf(music) - 6, binOf(music) + 7)) / 20)
    }
    /** By the clock of the sound: one reading each 40 ms, with the notes heard in the bouts. */
    window.watch = async (seconds) => {
      const start = ctx.currentTime
      const readings = []
      while (ctx.currentTime < start + seconds) {
        await new Promise((resolve) => setTimeout(resolve, 40))
        ears.forEach((ear, side) => ear.getFloatFrequencyData(spectra[side]))
        const levelsOf = (note) => spectra.map((spectrum) => spectrum[binOf(note)])
        // It may begin far away
        const heard = notes.filter((note) => Math.max(...levelsOf(note)) > -40)
        const apart = Math.max(0, ...heard.map((note) => Math.abs(levelsOf(note)[0] - levelsOf(note)[1])))
        readings.push({ at: ctx.currentTime - start, madness: loudest(), music: musicLevel(), heard, apart })
      }
      return readings
    }
  }, MUSIC, [...VIOLENCE, PARANOIA])
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText(HARVEY)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

const watch = (seconds) => app.evaluate((seconds) => window.watch(seconds), seconds)
const most = (readings, key) => Math.max(...readings.map((reading) => reading[key]))
const least = (readings, key) => Math.min(...readings.map((reading) => reading[key]))
const phaseOf = (index) => app.evaluate(async (index) =>
  (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators[index].mind.phase.name, index)
const ctrlZ = async () => {
  await app.evaluate(() => document.activeElement?.blur())
  for (const type of ['rawKeyDown', 'keyUp']) {
    await app.send('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 })
  }
}
/** When each note begins. */
function strikesOf(readings) {
  const strikes = []
  const lastHeard = new Map()
  for (const { at, heard } of readings) {
    for (const note of heard) {
      if (at - (lastHeard.get(note) ?? -Infinity) > 0.5) strikes.push({ at, note })
      lastHeard.set(note, at)
    }
  }
  return strikes
}
async function startBout(name, kind) {
  await app.click(name, '.sanity-list')
  await app.click('Perder 5')
  await app.click('INT passou')
  await app.evaluate((kind) => {
    const select = document.querySelector('.bout-controls select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, kind)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }, kind)
  await app.click('Iniciar surto')
}
let clean

test('a small loss is a brief shiver, and the music steadies itself', async () => {
  const before = await watch(1)
  clean = most(before, 'music')
  assert.equal(most(before, 'madness'), 0)
  await app.click(HARVEY, '.sanity-list')
  await app.click('Perder 1')
  const during = await watch(1.5)
  assert.ok(most(during, 'madness') > 0.02, `not heard: ${most(during, 'madness')}`)
  const swing = most(during, 'music') / least(during, 'music')
  await watch(1.5)
  const later = await watch(1)
  console.log(`  music: ${swing.toFixed(2)} times between its extremes, ${(most(later, 'music') / least(later, 'music')).toFixed(2)} later`)
  assert.ok(swing > 1.1, `the music did not tremble: ${swing}`)
  assert.ok(most(later, 'music') / least(later, 'music') < 1.05)
  assert.equal(most(later, 'madness'), 0)
})

test('a trauma strikes, and the tension stays until the Keeper decides', async () => {
  await app.click('Perder 5')
  const blow = most(await watch(1.5), 'madness')
  // The blow takes 4 s
  await watch(2.7)
  const tension = await watch(1.5)
  console.log(`  blow ${blow.toFixed(3)}, tension ${most(tension, 'madness').toFixed(3)}`)
  assert.ok(blow > 0.2 && blow <= 1, `blow: ${blow}`)
  assert.ok(most(tension, 'madness') > 0.02 && most(tension, 'madness') < blow, `tension: ${most(tension, 'madness')}`)
  await app.click('INT falhou')
  await watch(2.2)
  assert.equal(most(await watch(0.5), 'madness'), 0)
})

test('a bout goes on past any number of rounds, with the files of its pool', async () => {
  await startBout(HARVEY, 'violence')
  // The longest one ended at 26 s
  const readings = await watch(28)
  const strikes = strikesOf(readings)
  console.log(`  ${strikes.map(({ at, note }) => `${note} Hz at ${at.toFixed(1)} s`).join(', ')}`)
  assert.ok(strikes.length >= 5, `only ${strikes.length} strikes`)
  strikes.slice(1).forEach(({ note }, i) => assert.notEqual(note, strikes[i].note))
  assert.deepEqual([...new Set(strikes.map(({ note }) => note))].sort((a, b) => a - b), VIOLENCE)
  // Clipped, the tone of the test is louder
  assert.ok(most(readings.slice(-20), 'music') > clean * 1.3, 'the music is not deformed any more')
})

test('the newest of two bouts decides the music, and the older one takes it back', async () => {
  await startBout(JOANA, 'paranoia')
  const both = await watch(6.5)
  assert.ok(strikesOf(both).some(({ note }) => note === PARANOIA))
  assert.ok(both.every(({ heard }) => heard.length <= 2))
  assert.ok(most(both, 'apart') > 3, `the blow has no side: ${most(both, 'apart')} dB`)
  assert.ok(most(both.slice(-20), 'music') < clean * 0.3, 'the silence of paranoia is not heard')
  await app.click('Encerrar o surto')
  await watch(3.5)
  assert.ok(most(await watch(0.5), 'music') > clean * 1.3, 'the violence did not come back')
})

test('Ctrl+Z takes the bout and its sound away at once', async () => {
  await ctrlZ()
  assert.equal(await phaseOf(1), 'sane')
  assert.equal(await phaseOf(0), 'bout')
  await ctrlZ()
  await waitFor(async () => (await phaseOf(0)) === 'sane', 'the bout to be undone')
  const [, , ...after] = await watch(1)
  // The meter looks 40 ms back
  const left = after.filter(({ at }) => at > 0.2)
  assert.equal(most(left, 'madness'), 0)
  assert.ok(Math.abs(most(left, 'music') / clean - 1) < 0.05, `the music: ${most(left, 'music')}, ${clean} before`)
})

test('leaving in the middle of a bout and of a decision leaves only the music', async () => {
  await startBout(HARVEY, 'violence')
  await app.click(JOANA, '.sanity-list')
  await app.click('Perder 5')
  assert.ok(most(await watch(1), 'madness') > 0.05)
  await app.click('Preparo', '.session-modes')
  await app.click('Investigações', '.session-header')
  await watch(1.5)
  const later = await watch(5.5)
  assert.equal(most(later, 'madness'), 0)
  assert.ok(Math.abs(most(later, 'music') / clean - 1) < 0.05)
  assert.deepEqual(app.problems, [])
})
