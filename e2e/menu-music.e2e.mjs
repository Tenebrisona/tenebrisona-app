/** Listens to the music of the menu, sample by sample: its joints, its stops and what it leaves behind. */
import assert from 'node:assert/strict'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const RATE = 48_000
// Not a whole number of turns in the file or between the joints: a bare cut would show
const FREQUENCY = 440.3
const SECONDS = 6
const REAL_MUSIC = join(import.meta.dirname, '..', 'resources', 'audio', 'menu-theme.ogg')

let dir, music, vite, app
before(async () => {
  dir = createDataDir()
  music = join(dir, 'menu.wav')
  writeMusic(music)
  vite = await startVite()
  app = await launch(join(dir, 'data'), music)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

/** A sine on the left, where any click shows, and noise on the right, where equal power is a flat level. */
function writeMusic(path) {
  const frames = SECONDS * RATE
  const data = Buffer.alloc(44 + frames * 4)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + frames * 4, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(2, 22)
  data.writeUInt32LE(RATE, 24)
  data.writeUInt32LE(RATE * 4, 28)
  data.writeUInt16LE(4, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(frames * 4, 40)
  let seed = 7
  for (let i = 0; i < frames; i++) {
    seed = (seed * 48_271) % 2_147_483_647
    data.writeInt16LE(Math.round(0.3 * 32_767 * Math.sin((2 * Math.PI * FREQUENCY * i) / RATE)), 44 + i * 4)
    data.writeInt16LE(Math.round(0.6 * 32_767 * (seed / 2_147_483_647 - 0.5)), 46 + i * 4)
  }
  writeFileSync(path, data)
}

async function launch(dataDir, file) {
  process.env.TENEBRISONA_MENU_MUSIC = file
  const app = await launchApp(dataDir)
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { useMenuStore } = await import('/src/state/menu.store.ts')
    // The test decides what is heard, not the screen that is open or what is under the mouse
    useMenuStore.setState({ menuMusicEnabled: false, uiSoundsEnabled: false })
    await AudioEngine.resume()
    const { ctx } = AudioEngine
    const recorder = `registerProcessor('menu-recorder', class extends AudioWorkletProcessor {
      constructor({ processorOptions: { length } }) { super(); this.sides = [new Float32Array(length), new Float32Array(length)]; this.at = 0 }
      process([input]) {
        const room = this.sides[0].length - this.at
        if (room <= 0) return false
        this.sides.forEach((side, i) => { const heard = input[i] ?? input[0]; if (heard) side.set(heard.subarray(0, room), this.at) })
        this.at += 128
        if (this.at >= this.sides[0].length) this.port.postMessage(this.sides)
        return true
      }
    })`
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([recorder], { type: 'text/javascript' })))
    window.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    /** Both sides of what goes through a node, from now on. */
    window.record = async (from, seconds) => {
      const node = new AudioWorkletNode(ctx, 'menu-recorder', { processorOptions: { length: Math.round(seconds * ctx.sampleRate) } })
      const recorded = new Promise((resolve) => { node.port.onmessage = ({ data }) => resolve(data) })
      from.connect(node).connect(ctx.destination)
      const sides = await recorded
      from.disconnect(node)
      node.disconnect()
      return sides
    }
    window.peakOf = (samples) => samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0)
    window.levelsOf = (samples, seconds = 0.05) => {
      const size = Math.round(seconds * ctx.sampleRate)
      return Array.from({ length: Math.floor(samples.length / size) }, (_, i) =>
        Math.sqrt(samples.subarray(i * size, (i + 1) * size).reduce((sum, sample) => sum + sample ** 2, 0) / size))
    }
    /** The largest step that a sine cannot make, against its peak. */
    window.clickOf = (samples, frequency) => {
      const turn = 2 * Math.cos((2 * Math.PI * frequency) / ctx.sampleRate)
      let step = 0
      for (let i = 2; i < samples.length; i++) step = Math.max(step, Math.abs(samples[i] - turn * samples[i - 1] + samples[i - 2]))
      return step / window.peakOf(samples)
    }
  })
  return app
}

const startMusic = async (app) => {
  await app.evaluate(async () => {
    const { MenuMusic } = await import('/src/audio/MenuMusic.ts')
    MenuMusic.setVolume(1)
    MenuMusic.setWanted(true)
  })
  await waitFor(() => app.evaluate(async () => (await import('/src/audio/MenuMusic.ts')).MenuMusic.getStatus() === 'playing'), 'the music to play', 20_000)
}
const stopMusic = (app) => app.evaluate(async () => (await import('/src/audio/MenuMusic.ts')).MenuMusic.setWanted(false))

test('the joints have no hole and no click', async (t) => {
  await startMusic(app)
  await sleep(1700)
  // Every 4 s one pass gives way to the next: three joints
  const { hole, bump, click } = await app.evaluate(async (frequency) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const [sine, noise] = await window.record(AudioEngine.bus.masterOutput, 12)
    const levels = window.levelsOf(noise)
    const typical = [...levels].sort((a, b) => a - b)[levels.length >> 1]
    const db = (level) => 20 * Math.log10(Math.max(level, 1e-6) / typical)
    return { hole: db(Math.min(...levels)), bump: db(Math.max(...levels)), click: window.clickOf(sine, frequency) }
  }, FREQUENCY)
  t.diagnostic(`level from ${hole.toFixed(2)} to +${bump.toFixed(2)} dB, largest step ${click.toFixed(5)}`)
  assert.ok(hole > -1 && bump < 1, `the level goes from ${hole} to ${bump} dB`)
  assert.ok(click < 0.005, `a step of ${click}`)
})

test('it goes down to silence, and a fast return has no click', async (t) => {
  const { click, low, silence } = await app.evaluate(async (frequency) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { MenuMusic } = await import('/src/audio/MenuMusic.ts')
    const recording = window.record(AudioEngine.bus.masterOutput, 4)
    await window.wait(300)
    MenuMusic.setWanted(false)
    await window.wait(600)
    MenuMusic.setWanted(true)
    const [sine, noise] = await recording
    const levels = window.levelsOf(noise)
    MenuMusic.setWanted(false)
    await window.wait(1500)
    const after = await window.record(AudioEngine.bus.masterOutput, 0.5)
    return {
      click: window.clickOf(sine, frequency), low: Math.min(...levels) / Math.max(...levels),
      silence: Math.max(...after.map(window.peakOf))
    }
  }, FREQUENCY)
  t.diagnostic(`largest step ${click.toFixed(5)}, lowest level ${low.toFixed(2)}, after the stop ${silence}`)
  assert.ok(low < 0.8, 'the music did not go down')
  assert.ok(click < 0.005, `a step of ${click}`)
  assert.equal(silence, 0)
})

test('many starts leave no node connected, and the decoded file is freed', async (t) => {
  await app.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { connect, disconnect } = AudioNode.prototype
    window.connected = new Set()
    AudioNode.prototype.connect = function (...args) {
      window.connected.add(this)
      return connect.apply(this, args)
    }
    AudioNode.prototype.disconnect = function (...args) {
      if (args.length === 0) window.connected.delete(this)
      return disconnect.apply(this, args)
    }
    const { ctx } = AudioEngine
    const decode = ctx.decodeAudioData.bind(ctx)
    window.decoded = []
    ctx.decodeAudioData = async (data) => {
      const buffer = await decode(data)
      window.decoded.push(new WeakRef(buffer))
      return buffer
    }
  })
  // Past the release of the last test, so that this one decodes again
  await sleep(6500)
  const most = await app.evaluate(async () => {
    const { MenuMusic } = await import('/src/audio/MenuMusic.ts')
    let most = 0
    for (let i = 0; i < 60; i++) {
      MenuMusic.setWanted(i % 2 === 0)
      await window.wait((i * 37) % 200)
      most = Math.max(most, window.connected.size)
    }
    // Long enough for a whole fade-out and a joint between the changes
    for (let i = 0; i < 4; i++) {
      MenuMusic.setWanted(i % 2 === 0)
      await window.wait(i % 2 === 0 ? 4500 : 1500)
      most = Math.max(most, window.connected.size)
    }
    return most
  })
  // Two passes of two nodes each, the fade and the volume
  assert.ok(most <= 6, `${most} nodes at once`)
  assert.equal(await app.evaluate(() => window.connected.size), 0)
  await sleep(6500)
  await waitFor(async () => {
    await app.send('HeapProfiler.collectGarbage')
    return app.evaluate(() => window.decoded.length > 0 && window.decoded.every((ref) => ref.deref() === undefined))
  }, 'the decoded file to be freed', 20_000)
  t.diagnostic(`at most ${most} nodes, ${await app.evaluate(() => window.decoded.length)} decodes`)
})

test('the clicks are short and quiet', async (t) => {
  const measure = (sound) => app.evaluate(async (sound) => {
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    const { UiSounds } = await import('/src/audio/UiSounds.ts')
    const recording = window.record(AudioEngine.bus.sfxBus, 4)
    for (let i = 0; i < 16; i++) {
      await window.wait(200)
      UiSounds.play(sound)
    }
    const [samples] = await recording
    // A click is what comes after 50 ms of silence
    const clicks = []
    let last = -Infinity
    samples.forEach((sample, i) => {
      if (sample === 0) return
      if (i - last > 0.05 * AudioEngine.ctx.sampleRate) clicks.push({ from: i, peak: 0 })
      const click = clicks.at(-1)
      click.peak = Math.max(click.peak, Math.abs(sample))
      click.to = last = i
    })
    return clicks.map(({ from, to, peak }) => ({ ms: ((to - from) / AudioEngine.ctx.sampleRate) * 1000, db: 20 * Math.log10(peak) }))
  }, sound)
  for (const [sound, min, max] of [['press', -26, -22], ['hover', -40, -34]]) {
    const clicks = await measure(sound)
    const levels = clicks.map(({ db }) => db)
    const longest = Math.max(...clicks.map(({ ms }) => ms))
    t.diagnostic(`${sound}: ${clicks.length} clicks, ${Math.min(...levels).toFixed(1)} to ${Math.max(...levels).toFixed(1)} dB, up to ${longest.toFixed(1)} ms`)
    assert.ok(clicks.length >= 14, `${clicks.length} clicks`)
    assert.ok(Math.min(...levels) >= min && Math.max(...levels) <= max, `${sound} from ${levels}`)
    assert.ok(longest < 45, `${longest} ms`)
  }
})

test('the hook plays the music and the clicks of marked controls, as the settings say', async () => {
  await app.evaluate(async () => {
    // The copy of React that the app uses: another one would not know the hooks of this one
    const urlOf = async (file, name) => new RegExp(`"([^"]*/${name}\\.js[^"]*)"`).exec(await (await fetch(file)).text())[1]
    const load = async (file, name) => {
      const loaded = await import(await urlOf(file, name))
      return loaded.default ?? loaded
    }
    const { createRoot } = await load('/src/main.tsx', 'react-dom_client')
    const { createElement } = await load('/src/App.tsx', 'react')
    const { useMenuAudio } = await import('/src/audio/useMenuAudio.ts')
    const { UiSounds } = await import('/src/audio/UiSounds.ts')
    window.sounds = []
    const { play } = UiSounds
    UiSounds.play = (sound) => {
      window.sounds.push(sound)
      play.call(UiSounds, sound)
    }
    const host = document.createElement('div')
    document.body.append(host)
    host.style = 'position: fixed; top: 0; left: 0; z-index: 99999'
    const Probe = (options) => {
      useMenuAudio(options)
      return createElement('button', { 'data-ui-sound': '', style: { width: 80, height: 40 } }, 'Probe')
    }
    const root = createRoot(host)
    window.probe = (options) => root.render(createElement(Probe, options))
    window.endProbe = () => {
      root.unmount()
      host.remove()
    }
    window.probe({ isWanted: true, isLive: false })
  })
  const set = (settings) => app.evaluate(async (settings) => {
    (await import('/src/state/menu.store.ts')).useMenuStore.setState(settings)
  }, settings)
  const status = () => app.evaluate(async () => (await import('/src/audio/MenuMusic.ts')).MenuMusic.getStatus())
  const use = async () => {
    await app.evaluate(() => { window.sounds = [] })
    await app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 300 })
    await app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 40, y: 20 })
    await sleep(200)
    await app.clickAt({ x: 40, y: 20 })
    return app.evaluate(() => [...new Set(window.sounds)])
  }

  await set({ menuMusicEnabled: true, uiSoundsEnabled: true })
  await waitFor(async () => (await status()) === 'playing', 'the music of the hook')
  assert.deepEqual(await use(), ['hover', 'press'])
  await set({ menuMusicEnabled: false, uiSoundsEnabled: false })
  assert.equal(await status(), 'silent')
  assert.deepEqual(await use(), [])
  await set({ menuMusicEnabled: true })
  await waitFor(async () => (await status()) === 'playing', 'the music to return')
  await app.evaluate(() => window.endProbe())
  assert.equal(await status(), 'silent')
  await set({ menuMusicEnabled: false })
})

test('a file that cannot be read, or is not there, leaves the menu silent', async () => {
  const wantAgain = async () => {
    await stopMusic(app)
    // Until the decoded file is let go
    await sleep(6500)
    await app.evaluate(async () => (await import('/src/audio/MenuMusic.ts')).MenuMusic.setWanted(true))
    await waitFor(() => app.evaluate(async () => (await import('/src/audio/MenuMusic.ts')).MenuMusic.getStatus() === 'unavailable'), 'the music to be unavailable')
  }
  assert.deepEqual(app.problems, [])
  writeFileSync(music, 'this is not music')
  await wantAgain()
  assert.equal(app.problems.length, 1)
  assert.match(app.problems.pop(), /Could not read the music of the menu/)
  await startAfterRemoval()
  assert.deepEqual(app.problems, [])

  async function startAfterRemoval() {
    await stopMusic(app)
    rmSync(music)
    writeMusic(music)
    await startMusic(app)
    rmSync(music)
    await wantAgain()
  }
})

test('it plays in the menu, and never in the Liber, in a session or behind one', async () => {
  writeMusic(music)
  const app = await launch(join(dir, 'screens'), music)
  /** Loudest sample at the output of the app, after the fade of a change of screen. */
  const heard = async () => {
    await sleep(1600)
    return app.evaluate(async () => {
      const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
      return Math.max(...(await window.record(AudioEngine.bus.masterOutput, 0.4)).map(window.peakOf))
    })
  }
  const plays = () => waitFor(async () => (await heard()) > 0.01, 'the music', 20_000)
  try {
    await app.evaluate(async () => {
      await window.api.createInvestigation({ title: 'Casa', type: 'oneshot', notes: '' })
      // The clicks of the keys would be heard too
      const { useMenuStore } = await import('/src/state/menu.store.ts')
      useMenuStore.setState({ menuMusicEnabled: true, uiSoundsEnabled: false })
    })
    await plays()
    await app.click('Configurações')
    await plays()
    await app.click('Liber Azathoth')
    assert.equal(await heard(), 0, 'in the Liber')
    await app.click('Investigações')
    await plays()
    await app.click('Abrir Casa')
    assert.equal(await heard(), 0, 'in the session')
    await app.click('Ao Vivo', '.session-modes')
    assert.equal(await heard(), 0, 'in Ao Vivo')
    await app.click('Preparo', '.session-modes')
    await app.click('Menu principal')
    assert.equal(await heard(), 0, 'behind the menu, the session is still open')
    await app.evaluate(async () => (await import('/src/features/investigations/investigation.store.ts')).useInvestigationStore.getState().setActive(null))
    await plays()
    assert.deepEqual(app.problems, [])
  } finally {
    await app.kill()
  }
})

test('the real music joins its end to its beginning', { skip: !existsSync(REAL_MUSIC) && 'this copy has no music' }, async (t) => {
  const app = await launch(join(dir, 'real'), REAL_MUSIC)
  try {
    // The menu may have decoded it when it opened: until that is let go
    await waitFor(() => app.evaluate(async () => {
      const { MenuMusic } = await import('/src/audio/MenuMusic.ts')
      return MenuMusic.buffer === null && MenuMusic.loading === null
    }), 'the file of the opening to be let go', 60_000)
    // Three minutes of waiting for one joint: only the first and the last 10 s are kept
    await app.evaluate(async () => {
      const { ctx } = (await import('/src/audio/AudioEngine.ts')).AudioEngine
      const decode = ctx.decodeAudioData.bind(ctx)
      ctx.decodeAudioData = async (data) => {
        const startedAt = performance.now()
        const whole = await decode(data)
        window.decodedIn = performance.now() - startedAt
        window.megabytes = (whole.length * whole.numberOfChannels * 4) / 2 ** 20
        const half = 10 * ctx.sampleRate
        const short = ctx.createBuffer(whole.numberOfChannels, half * 2, ctx.sampleRate)
        for (let i = 0; i < whole.numberOfChannels; i++) {
          short.copyToChannel(whole.getChannelData(i).subarray(0, half), i)
          short.copyToChannel(whole.getChannelData(i).subarray(whole.length - half), i, half)
        }
        return short
      }
    })
    await startMusic(app)
    // The two halves meet at 10 s, and the joint goes from 18 to 20 s
    await sleep(12_000)
    const result = await app.evaluate(async () => {
      const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
      const { sampleRate } = AudioEngine.ctx
      const [samples] = await window.record(AudioEngine.bus.masterOutput, 12)
      const stepOf = (part) => part.reduce((most, sample, i) => (i === 0 ? 0 : Math.max(most, Math.abs(sample - part[i - 1]))), 0)
      const db = (level) => 20 * Math.log10(Math.max(level, 1e-6))
      const cut = (from, to) => samples.subarray(from * sampleRate, to * sampleRate)
      // Wide enough for the time that the first messages took
      const joint = cut(5, 9)
      return {
        lowest: db(Math.min(...window.levelsOf(joint, 0.2))), highest: db(Math.max(...window.levelsOf(joint, 0.2))),
        before: db(window.levelsOf(cut(1, 5), 4)[0]), after: db(window.levelsOf(cut(9, 12), 3)[0]),
        jointStep: stepOf(joint), otherStep: Math.max(stepOf(cut(0, 5)), stepOf(cut(9, 12))),
        decodedIn: window.decodedIn, megabytes: window.megabytes
      }
    })
    t.diagnostic(`decoded in ${result.decodedIn.toFixed(0)} ms, ${result.megabytes.toFixed(0)} MB`)
    t.diagnostic(`joint from ${result.lowest.toFixed(1)} to ${result.highest.toFixed(1)} dB, ${result.before.toFixed(1)} before and ${result.after.toFixed(1)} after; step ${result.jointStep.toFixed(4)}, ${result.otherStep.toFixed(4)} elsewhere`)
    assert.ok(result.lowest > Math.min(result.before, result.after) - 15, 'there is a hole in the joint')
    assert.ok(result.jointStep < result.otherStep * 2, 'there is a click in the joint')
    assert.deepEqual(app.problems, [])
  } finally {
    await app.kill()
  }
})
