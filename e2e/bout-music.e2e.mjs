/** The music that the Keeper chooses for a bout, from the page of the effects to the speakers. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

/** The musics are told apart by their note. */
const [TRACK, OWN, LIBRARY] = [400, 900, 1700]
const NAME = 'Harvey Walters'

let dir, vite, app
before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const frequency of [TRACK, OWN, LIBRARY]) writeTone(join(dir, `${frequency}.wav`), { seconds: 12, frequency, amplitude: 0.2 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (dir, notes, character_name) => {
    for (const note of notes) await window.api.importAsset({ title: `Nota ${note}`, type: 'music', file_path: `${dir}/${note}.wav` })
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    const mind = { sanity: 80, mythos: 0, dayStart: 80, dayLoss: 0, phase: { name: 'sane' } }
    await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
  }, dir.replaceAll('\\', '/'), [TRACK, LIBRARY], NAME)
  await app.reload()
  await app.evaluate(async (notes) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    await AudioEngine.resume()
    const { ctx, bus } = AudioEngine
    const meter = new AnalyserNode(ctx, { fftSize: 4096, smoothingTimeConstant: 0 })
    bus.masterOutput.connect(meter)
    const bins = new Float32Array(meter.frequencyBinCount)
    /** The level of each note now, in dB. Full silence is -Infinity, which would arrive here as null. */
    window.levels = () => {
      meter.getFloatFrequencyData(bins)
      return Object.fromEntries(notes.map((note) => {
        const bin = Math.round((note * 4096) / ctx.sampleRate)
        return [note, Math.max(-200, ...bins.subarray(bin - 2, bin + 3))]
      }))
    }
  }, [TRACK, OWN, LIBRARY])
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

const HEARD = -30
const SILENT = -60
const levels = () => app.evaluate(() => window.levels())
const hears = (note, others) => waitFor(async () => {
  const now = await levels()
  return now[note] > HEARD && others.every((other) => now[other] < SILENT)
}, `only ${note} Hz to be heard`)
const music = () => app.evaluate(() => window.api.getPsychologicalConfig().then(({ music }) => music))
/** Only to look at them: the sizes of the design. */
const shoot = async (name) => {
  if (!process.env.E2E_SHOTS) return
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await new Promise((resolve) => setTimeout(resolve, 300))
    await app.screenshot(join(process.env.E2E_SHOTS, `${name}-${width}.png`))
  }
  await app.send('Emulation.clearDeviceMetricsOverride')
}

test('the Keeper gives a bout a music of the computer and another of the library', async () => {
  await app.click('Liber Azathoth')
  await app.click('Efeitos Psicológicos')
  await app.waitForText('Surtos da Tabela VII')
  await app.click('Ajustes de Mania')
  await app.waitForText('Música do surto')
  await app.chooseFiles('.bout-music input[type=file]', [join(dir, `${OWN}.wav`)])
  await app.waitForText('1 música adicionada.')
  assert.deepEqual((await music()).map(({ kind, enabled, volume }) => [kind, enabled, volume]), [['mania', true, 1]])
  await app.click('Escolher na biblioteca uma música para Mania')
  await app.pickSound(`Nota ${LIBRARY}`)
  await waitFor(async () => (await music()).length === 2, 'the second music')
  // Only the first one stays on
  await app.evaluate((title) => document.querySelector(`.bout-music [data-track] input[type=checkbox][aria-label*="${title}"]`).click(), `Nota ${LIBRARY}`)
  await waitFor(async () => (await music())[1].enabled === false, 'the second music to be off')
  await shoot('bout-music-page')
})

test('the page plays one music, and the bout with it', async () => {
  await app.click(`Ouvir ${OWN}`)
  await hears(OWN, [TRACK, LIBRARY])
  await app.click(`Parar ${OWN}`)
  await waitFor(async () => (await levels())[OWN] < SILENT, 'silence')
  await app.click('Ouvir o surto Mania')
  await hears(OWN, [TRACK, LIBRARY])
  await app.click('Parar o surto Mania')
  await waitFor(async () => (await levels())[OWN] < SILENT, 'silence')
})

test('in the session it takes the place of the soundtrack, which comes back', async () => {
  await app.evaluate(async (title) => {
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
    await AssetPlayer.startLoop(useAudioStore.getState().assets.find((asset) => asset.title === title))
  }, `Nota ${TRACK}`)
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText(NAME)
  await hears(TRACK, [OWN, LIBRARY])

  await app.click(NAME, '.sanity-list')
  await app.click('Perder 5')
  await app.click('INT passou')
  await app.choose('.bout-controls select', 'Mania')
  await app.click('Iniciar surto')
  await hears(OWN, [TRACK, LIBRARY])
  await app.waitForText(`Surto: ${OWN}`)
  await shoot('bout-music-live')

  await app.click('Encerrar o surto')
  await hears(TRACK, [OWN, LIBRARY])
  assert.equal(await app.evaluate(() => document.querySelector('.now-end') === null), true)
})

test('the Keeper stops only the music, and the bout goes on', async () => {
  await app.choose('.bout-controls select', 'Mania')
  await app.click('Iniciar surto')
  await hears(OWN, [TRACK, LIBRARY])
  await app.click('Parar a música do surto e voltar à trilha')
  await waitFor(async () => {
    const now = await levels()
    return now[OWN] < SILENT && now[TRACK] > HEARD - 10
  }, 'the soundtrack to be back under the bout')
  await app.waitForText('Encerrar o surto')
  assert.deepEqual(app.problems, [])
})
