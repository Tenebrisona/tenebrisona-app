/** Private whispers by the virtual tabletop: the app, the real module in the browsers of a Keeper and of two players, and only the right one hears. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import Database from 'better-sqlite3'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'
import { openFoundryTable } from './foundry-table.mjs'
import { openPhone } from './phone.mjs'

const TITLE = 'Grito do porão'
let dir, vite, app, table, port, token
let browsers = {}

const status = () => app.evaluate(async () => (await import('/src/state/whisper.store.ts')).useWhisperStore.getState().status)
const listening = async () => (await status()).online.map(({ investigatorId }) => investigatorId)
const send = (id, cue) => app.evaluate(async (id, cue) => (await import('/src/state/whisper.store.ts')).sendWhisper(id, cue), id, cue)
const sanity = (id, ...events) => app.evaluate(async (id, events) => {
  const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
  for (const event of events) useInvestigatorsStore.getState().dispatchSanity(id, event)
}, id, events)
const soundsAtTable = () => app.evaluate(async () => (await import('/src/audio/BoutSounds.ts')).BoutSounds.sounding.length)
const isHeard = (user) => waitFor(async () => (await browsers[user].peak()) > 0.01, `the sound of ${user}`, 6000)

/** Everybody enters, and each player touches the page once. */
async function enter(version) {
  await Promise.all(Object.values(browsers).map((browser) => browser.kill()))
  const keeper = { version, port, token }
  const [gm, ana, rui] = await Promise.all([
    openPhone(table.urlOf('gm', keeper)), openPhone(table.urlOf('ana', { version })), openPhone(table.urlOf('rui', { version }))
  ])
  browsers = { gm, ana, rui }
  for (const browser of [gm, ana, rui]) await waitFor(() => browser.evaluate(() => window.isLoaded === true), 'the module')
}

before(async () => {
  dir = createDataDir()
  const native = join(dir, 'native')
  mkdirSync(join(native, 'stingers'), { recursive: true })
  writeTone(join(native, 'stingers', 'mania_01.ogg'), { seconds: 2, frequency: 700 })
  const file = join(dir, `${TITLE}.wav`)
  // Bigger than one piece
  writeTone(file, { seconds: 4, frequency: 500 })
  port = await new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
  vite = await startVite()
  process.env.TENEBRISONA_NATIVE_SOUNDS = native
  writeFileSync(join(dir, 'choices.json'), JSON.stringify([dir]))
  app = await launchApp(join(dir, 'data'), { openFrom: join(dir, 'choices.json') }).finally(() => delete process.env.TENEBRISONA_NATIVE_SOUNDS)
  await app.evaluate(async (file, title, port) => {
    const { asset } = await window.api.importAsset({ file_path: file, title, type: 'sfx' })
    await window.api.updateAsset(asset.id, { favorite: 1 })
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    for (const character_name of ['Harvey Walters', 'Irene Castro']) {
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
    await window.api.configureVtt({ enabled: true, port })
    await window.api.exportVttModule()
  }, file.replaceAll('\\', '/'), TITLE, port)
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  const db = new Database(join(dir, 'data', 'tenebrisona.db'), { readonly: true })
  token = db.prepare("SELECT value FROM settings WHERE key = 'vtt_token'").get().value
  db.close()
  table = await openFoundryTable(join(dir, 'tenebrisona-vtt'))
})
after(async () => {
  await Promise.all(Object.values(browsers).map((browser) => browser.kill()))
  table?.close()
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

for (const version of ['13', '12']) {
  test(`version ${version}: only the owner of the actor hears, and only after a touch`, async () => {
    await enter(version)
    await waitFor(async () => (await browsers.gm.evaluate(() => window.notices)).includes('TENEBRISONA.Status.connected'), 'the bridge')
    await sleep(500)
    assert.deepEqual(await listening(), [], 'no browser gives sound before a touch')
    await browsers.ana.tapConnect()
    await waitFor(async () => (await listening()).join() === '1', 'Ana to listen')
    await browsers.rui.tapConnect()
    await waitFor(async () => (await listening()).join() === '1,2', 'Rui to listen')
    assert.equal((await status()).state, 'off', 'the room of the phones stays closed')

    // One of the browser, and a file of the Liber
    const { cueId } = await send(1, { kind: 'synth', synth: 'abyss' })
    assert.ok(cueId)
    await isHeard('ana')
    assert.equal(await browsers.rui.peak(), 0)
    await app.evaluate(async () => (await import('/src/state/whisper.store.ts')).stopWhisper(1))
    await waitFor(async () => (await browsers.ana.peak()) < 0.001, 'the silence')
    assert.ok((await send(1, { kind: 'asset', assetId: 1 })).cueId)
    await isHeard('ana')
    assert.equal(await browsers.rui.peak(), 0)
    assert.equal(await browsers.gm.peak(), 0)
    await waitFor(async () => (await status()).online[0].isPlaying, 'the app to know that it plays')
    await app.click('Parar tudo')
    await waitFor(async () => (await browsers.ana.peak()) < 0.001, 'the silence of "Parar tudo"')

    const packets = await browsers.rui.evaluate(() => window.heard.filter(({ type, to }) => type !== 'hello' && to === 'rui'))
    assert.deepEqual(packets, [])
    for (const browser of [browsers.ana, browsers.rui]) {
      const heard = await browser.evaluate(() => JSON.stringify(window.heard))
      for (const secret of [TITLE, token, 'abyss', 'mania']) assert.ok(!heard.includes(secret), secret)
      assert.deepEqual(browser.problems, [])
    }
    if (version === '13') assert.equal(await browsers.rui.evaluate(() => window.heard.some(({ type }) => type === 'cue' || type === 'piece')), false)
  })
}

test('the bout of a player goes to them with the sting of the app, and to the table when they leave', async () => {
  await sanity(1, { type: 'sanity_lost', amount: 5 }, { type: 'int_check_passed', hours: 5 }, { type: 'bout_started', kind: 'mania', rounds: 5 })
  await isHeard('ana')
  assert.equal(await soundsAtTable(), 0)
  assert.equal(await browsers.rui.peak(), 0)
  await browsers.gm.evaluate(() => window.leave('ana'))
  await waitFor(async () => (await soundsAtTable()) === 1, 'the table to take it')
  await waitFor(async () => (await listening()).join() === '2', 'Ana to be away')
  await sanity(1, { type: 'bout_ended' })
})

test('the sheet says who listens there, and the whisper goes without a room', async () => {
  await browsers.gm.evaluate(() => window.leave('ana', true))
  await browsers.ana.tapConnect()
  await browsers.ana.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true })))
  await app.click('Investigadores', '.session-tabs')
  await app.waitForText('No Foundry VTT')
  await app.click('Sussurrar para Irene Castro')
  await app.click(TITLE, '.whisper-menu')
  await app.waitForText(`Tocando em particular: ${TITLE}`)
  await isHeard('rui')
  await app.click('Parar o sussurro')
  if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, 'online-menu.png'))
  assert.deepEqual(app.problems, [])
})

test('the Keeper whispers from Foundry, and only the player of that investigator hears', async () => {
  await waitFor(async () => (await listening()).join() === '1,2', 'both to listen')
  await waitFor(async () => (await browsers.rui.peak()) < 0.001, 'the silence')
  await browsers.gm.evaluate(() => game.tenebrisona.whisper('Harvey Walters', { assetId: 1 }))
  await isHeard('ana')
  assert.equal(await browsers.rui.peak(), 0)
  assert.equal(await soundsAtTable(), 0)
  assert.deepEqual(browsers.gm.problems, [])
})
