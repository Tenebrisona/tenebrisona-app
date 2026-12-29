/** The bot of Discord, from the token to the sound in the call, with a pretend Discord in this computer. */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import Database from 'better-sqlite3'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'
import { BAD_TOKEN, CHANNEL, OTHER_CHANNEL, startFakeDiscord, TOKEN } from './fake-discord.mjs'

const SECTION = '.settings-discord'
let dir, vite, app, discord
const open = () => launchApp(join(dir, 'data'), { preload: join(import.meta.dirname, 'fake-discord-main.cjs') })
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `discord-${name}.png`))
const text = () => app.evaluate((selector) => document.querySelector(selector).innerText, SECTION)
const says = (words) => waitFor(async () => (await text()).includes(words), words, 25_000)
const type = (value) => app.evaluate((value) => {
  const input = document.querySelector('.settings-discord input[type=password]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, value)
const choose = (index, value) => app.evaluate((index, value) => {
  const select = document.querySelectorAll('.settings-discord select')[index]
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
}, index, value)
const openSettings = async () => {
  await app.click('Configurações')
  await app.click('Mesa Conectada', '.settings-tabs')
  await waitFor(() => app.evaluate(() => document.querySelector('.settings-discord') !== null), 'the settings')
}
/** How loud each of these is in each ear of the call, over the last second. The page has the decoder. */
const heard = async (...frequencies) => {
  await sleep(1500)
  const last = discord.packets.slice(-50).map(({ opus }) => opus.toString('base64'))
  return app.evaluate(async (packets, frequencies) => {
    const channels = [[], []]
    const decoder = new AudioDecoder({
      output: (data) => {
        for (const channel of [0, 1]) {
          const samples = new Float32Array(data.numberOfFrames)
          data.copyTo(samples, { planeIndex: channel, format: 'f32-planar' })
          channels[channel].push(...samples)
        }
        data.close()
      },
      error: (error) => console.error(error)
    })
    decoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2 })
    packets.forEach((packet, i) => decoder.decode(new EncodedAudioChunk({
      type: 'key', timestamp: i * 20000, data: Uint8Array.from(atob(packet), (c) => c.charCodeAt(0))
    })))
    await decoder.flush()
    return channels.map((samples) => frequencies.map((frequency) => {
      let re = 0, im = 0
      samples.forEach((sample, i) => {
        re += sample * Math.cos((2 * Math.PI * frequency * i) / 48000)
        im += sample * Math.sin((2 * Math.PI * frequency * i) / 48000)
      })
      return Number(((2 * Math.hypot(re, im)) / samples.length).toFixed(3))
    }))
  }, last, frequencies)
}
/** A tone only in the left of the music, another only in the right of the effects, and one in the microphone. */
const play = () => app.evaluate(async () => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const { ctx, bus, liveVoiceInput } = AudioEngine
  const tone = (frequency, pan, to) => {
    const source = new OscillatorNode(ctx, { frequency })
    source.connect(new GainNode(ctx, { gain: 0.2 })).connect(new StereoPannerNode(ctx, { pan })).connect(to)
    source.start()
    return source
  }
  window.tones = [tone(400, -1, bus.ambientBus), tone(1000, 1, bus.sfxBus), tone(2500, 0, liveVoiceInput)]
})
const hush = () => app.evaluate(() => window.tones?.splice(0).forEach((source) => source.stop()))
const table = () => app.evaluate(async () => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  const meter = new AnalyserNode(AudioEngine.ctx, { fftSize: 2048 })
  AudioEngine.output.connect(meter)
  await new Promise((resolve) => setTimeout(resolve, 300))
  const samples = new Float32Array(2048)
  meter.getFloatTimeDomainData(samples)
  AudioEngine.output.disconnect(meter)
  return Math.max(...samples)
})

before(async () => {
  dir = createDataDir()
  discord = await startFakeDiscord()
  process.env.TENEBRISONA_DISCORD_API = discord.api
  vite = await startVite()
  app = await open()
  await openSettings()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await discord?.close()
  await removeDir(dir)
})

test('a token that is wrong is told, and one that Discord refuses too', async () => {
  await says('Desligado')
  await type('not a token')
  await app.click('Salvar e conectar', SECTION)
  await says('Isto não parece um token de Bot')
  await type(BAD_TOKEN)
  await app.click('Salvar e conectar', SECTION)
  await says('O Discord recusou o token')
  assert.equal(discord.isOnline(), false)
})

test('the right token connects, and stays out of the page and of the disk', async () => {
  await app.click('Trocar token', SECTION)
  await type(TOKEN)
  await app.click('Salvar e conectar', SECTION)
  await says('Pronto: Azathoth')
  await waitFor(() => app.evaluate(() => document.querySelectorAll('.settings-discord select').length === 2), 'the servers')
  assert.equal(await app.evaluate(() => document.querySelector('.settings-discord input[type=password]')), null)
  const status = await app.evaluate(() => window.api.getDiscordStatus())
  assert.equal(status.hasToken, true)
  assert.ok(!JSON.stringify([status, await app.evaluate(() => window.api.getSettings())]).includes(TOKEN))
  const db = new Database(join(dir, 'data', 'tenebrisona.db'), { readonly: true })
  const { value } = db.prepare("SELECT value FROM settings WHERE key = 'discord_bot_token'").get()
  db.close()
  // Without a keyring, as in a container, the system has no way to encrypt
  if (value.startsWith('safe:')) {
    for (const file of readdirSync(join(dir, 'data')).filter((name) => name.startsWith('tenebrisona.db'))) {
      assert.ok(!readFileSync(join(dir, 'data', file)).includes(TOKEN), file)
    }
  }
})

test('only the channels where the bot may speak can be chosen, and the invite asks for nothing else', async () => {
  assert.deepEqual(await app.evaluate(() => [...document.querySelectorAll('.settings-discord select')[1].options].map(({ text, disabled }) => [text, disabled])), [
    ['Mesa', false], ['Guardiões (sem permissão)', true], ['Biblioteca', false]
  ])
  assert.equal(await app.evaluate(() => window.api.copyDiscordInviteUrl()),
    'https://discord.com/oauth2/authorize?client_id=222222222222222222&scope=bot&permissions=3145728')
})

test('the call hears the app in stereo, one packet each 20 ms, and not the microphone', async () => {
  await app.click('Entrar no canal', SECTION)
  await says('Transmitindo em #Mesa')
  assert.deepEqual(discord.moves, [CHANNEL])
  for (const [width, height] of [[800, 600], [1280, 720], [1920, 1080]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await app.evaluate(() => document.querySelector('.settings-discord').scrollIntoView({ block: 'start' }))
    assert.ok(await app.evaluate(() => {
      const section = document.querySelector('.settings-discord')
      return section.scrollWidth <= section.clientWidth
    }), `nothing sticks out at ${width}`)
    await shot(`settings-${width}`)
  }
  await app.send('Emulation.clearDeviceMetricsOverride')
  await play()
  const [left, right] = await heard(400, 1000, 2500)
  assert.ok(left[0] > 0.1 && left[1] < 0.02, `left ${left}`)
  assert.ok(right[1] > 0.1 && right[0] < 0.02, `right ${right}`)
  assert.ok(left[2] < 0.01 && right[2] < 0.01, 'the live voice stays out')
  const some = discord.packets.slice(-50)
  assert.ok(Math.abs((some.at(-1).at - some[0].at) / 49 - 20) < 1, 'the pace of the packets')
  assert.ok(some.every(({ sequence, timestamp }, i) => i === 0 || ((sequence - some[i - 1].sequence) & 0xffff) === 1 && ((timestamp - some[i - 1].timestamp) >>> 0) === 960))
  // Near 128 kbit/s
  const bits = some.reduce((all, { opus }) => all + opus.length * 8, 0)
  assert.ok(bits > 60_000 && bits < 200_000, `${bits} bits in a second`)
  assert.deepEqual(discord.problems, [])
})

test('the volume of the call, the live voice and the table each change on their own', async () => {
  const [before] = await heard(400)
  assert.ok((await table()) > 0.1)
  await app.evaluate(async () => {
    const { saveDiscordSettings } = await import('/src/state/discord.store.ts')
    await saveDiscordSettings({ discordStreamVolume: 0.5 })
  })
  await app.evaluate(() => ['voice', 'mute'].forEach((name) => document.getElementById(`settings-discord-${name}`).click()))
  const [left, right] = await heard(400, 2500)
  assert.ok(Math.abs(left[0] / before[0] - 0.5) < 0.1, `${left[0]} of ${before[0]}`)
  assert.ok(left[1] > 0.03 && right[1] > 0.03, 'the live voice is there')
  assert.ok((await table()) < 0.001, 'the table is silent')
})

test('Discord muting the bot is told', async () => {
  discord.mute(true)
  await says('O Discord deixou o Bot mudo')
  assert.ok((await table()) > 0.1, 'somebody has to hear')
  discord.mute(false)
  await waitFor(async () => !(await text()).includes('deixou o Bot mudo'), 'the warning to go')
})

test('a connection that falls gives the table its sound back, and comes back by itself', async () => {
  discord.setDown(true)
  await says('A transmissão caiu')
  assert.ok((await table()) > 0.1, 'the table hears again')
  const many = discord.packets.length
  discord.setDown(false)
  await says('Transmitindo em #Mesa')
  await waitFor(async () => discord.packets.length > many + 50, 'the packets')
  const [left] = await heard(400)
  assert.ok(left[0] > 0.05)
  assert.ok((await table()) < 0.001)
})

test('the bot changes channel, and leaves at once', async () => {
  await choose(1, OTHER_CHANNEL)
  await app.click('Entrar no canal', SECTION)
  await says('Transmitindo em #Biblioteca')
  assert.deepEqual(discord.moves.slice(-2), [null, OTHER_CHANNEL])
  await app.click('Sair do canal', SECTION)
  await says('Pronto: Azathoth')
  await waitFor(async () => discord.moves.at(-1) === null, 'the goodbye')
  assert.ok((await table()) > 0.1)
  await sleep(300)
  const many = discord.packets.length
  await sleep(500)
  assert.equal(discord.packets.length, many)
})

test('a bot turned off while its connection is down stays off when the internet is back', async () => {
  discord.setDown(true)
  await says('Conectando')
  await app.click('Desconectar o Bot', SECTION)
  await says('Desligado')
  discord.setDown(false)
  // It tries again each half second
  await sleep(2000)
  assert.equal(discord.isOnline(), false)
  await app.click('Conectar o Bot', SECTION)
  await says('Pronto: Azathoth')
})

test('somebody removes the bot in the middle of a session: the Keeper knows it at once', async () => {
  await app.evaluate(async () => {
    await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
  })
  await app.reload()
  await openSettings()
  await app.click('Entrar no canal', SECTION)
  await says('Transmitindo em #Biblioteca')
  await app.evaluate(async () => {
    const { useInvestigationStore } = await import('/src/features/investigations/investigation.store.ts')
    useInvestigationStore.getState().setActive((await window.api.getInvestigations())[0])
  })
  await app.click('Investigações')
  await waitFor(() => app.evaluate(() => document.querySelector('.session-signals .signal-discord')?.textContent.includes('Biblioteca')), 'the signal')
  discord.kick()
  await app.waitForText('A transmissão no Discord parou. Alguém tirou o Bot do canal de voz.')
  assert.equal(await app.evaluate(() => document.querySelector('.signal-discord')), null)
})

test('closing the app takes the bot out of the call', async () => {
  await app.evaluate(async (guild, channel) => window.api.joinDiscordChannel(guild, channel), '333333333333333333', CHANNEL)
  await waitFor(() => app.evaluate(async () => (await window.api.getDiscordStatus()).state === 'streaming'), 'the call')
  await app.evaluate(() => window.api.updateSettings({ discordAutoConnect: true }))
  await app.close()
  await waitFor(async () => !discord.isOnline(), 'the bot to go offline', 3000)
  assert.equal(discord.moves.at(-1), null)
})

test('opened again, it goes back to the last channel, because the Keeper asked', async () => {
  app = await open()
  await waitFor(() => app.evaluate(async () => (await window.api.getDiscordStatus()).state === 'streaming'), 'the call', 20_000)
  assert.equal(discord.moves.at(-1), CHANNEL)
  await openSettings()
  await app.click('Remover token', SECTION)
  await app.click('Remover token', '.modal, dialog')
  await says('Desligado')
  await waitFor(async () => !discord.isOnline(), 'the bot to go offline')
  assert.equal(await app.evaluate(async () => (await window.api.getDiscordStatus()).hasToken), false)
  assert.deepEqual(discord.problems, [])
  await hush()
})
