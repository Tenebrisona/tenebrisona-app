/** The recordings that come with the app: heard in the session, and shown for what they are. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const RECORDED = ['mythos.level3_ambience', 'mythos.level3_heartbeat', 'push.tension_loop']
const CHASES = ['chase.pulse_loop.vehicle', 'chase.pulse_loop.cosmic']
const STINGS = ['faint_01', 'faint_02', 'faint_03', 'faint_04', 'faint_05']
let dir, vite, app
before(async () => {
  dir = createDataDir()
  const folder = join(dir, 'native')
  mkdirSync(join(folder, 'stingers'), { recursive: true })
  // Chromium looks at what is inside, and not at the name
  for (const id of [...RECORDED, ...CHASES]) writeTone(join(folder, `${id}.ogg`), { seconds: 16, frequency: 100, amplitude: 0.1 })
  STINGS.forEach((id, i) => writeTone(join(folder, 'stingers', `${id}.ogg`), { seconds: 2 + i, frequency: 300, amplitude: 0.1 }))
  vite = await startVite()
  process.env.TENEBRISONA_NATIVE_SOUNDS = folder
  app = await launchApp(join(dir, 'data')).finally(() => delete process.env.TENEBRISONA_NATIVE_SOUNDS)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('the app finds its recordings, and reads them ahead', async () => {
  assert.deepEqual(await app.evaluate(() => window.api.getNativeRecordings()), { slots: RECORDED, chases: CHASES, stingers: STINGS })
  await waitFor(() => app.evaluate(async (ids) => {
    const { NativeSounds } = await import('/src/audio/NativeSounds.ts')
    return ids.every((id) => NativeSounds.playsRecording(id) && NativeSounds.clipOf(id) !== null)
  }, RECORDED), 'the recordings to be read')
})

test('level 3 plays the two recordings, and level 2 its synthesizer', async () => {
  const kinds = await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { MythosScheduler } = await import('/src/audio/MythosScheduler.ts')
    await AudioEngine.resume()
    const heard = {}
    for (const level of [2, 3]) {
      MythosScheduler.apply({ level, isVacuum: false })
      heard[level] = Object.entries(MythosScheduler.layers).flatMap(([id, layer]) => layer.playing && layer.stopTimer === null ? [[id, layer.playing.key.split(' ')[0]]] : [])
    }
    MythosScheduler.suspend()
    return heard
  })
  assert.deepEqual(kinds, { 2: [['drone', 'synthetic']], 3: [['ambience', 'file'], ['heartbeat', 'file']] })
})

test('a terrain of the chase plays its recording, and one without a file its synthesizer', async () => {
  const heard = await waitFor(() => app.evaluate(async () => {
    const { NativeSounds } = await import('/src/audio/NativeSounds.ts')
    const has = (style) => NativeSounds.clipOf('chase.pulse_loop', style) !== null
    return has('vehicle') && has('cosmic') ? { foot: has('foot'), underground: has('underground') } : null
  }), 'the recordings of the terrains to be read')
  assert.deepEqual(heard, { foot: false, underground: false })
})

test('a bout strikes with the stings of the app', async () => {
  const heard = await waitFor(() => app.evaluate(async () => {
    const { StingerPools } = await import('/src/audio/StingerPools.ts')
    const drawnAt = (moment) => {
      const drawn = Array.from({ length: 24 }, () => StingerPools.drawOfApp('faint', moment))
      return drawn.includes(null) ? [] : [...new Set(drawn.map((sting) => sting === 'slot' ? sting : StingerPools.appStingerOf(sting.id)))].sort()
    }
    const heard = { opening: drawnAt('opening'), after: drawnAt('after') }
    return heard.opening.length === 3 && heard.after.length === 3 ? heard : null
  }), 'the stings to be read')
  // The fall only opens the faint
  assert.deepEqual(heard, { opening: ['faint_01', 'faint_02', 'slot'], after: ['faint_03', 'faint_04', 'faint_05'] })
})
