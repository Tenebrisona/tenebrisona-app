/** The bridge for virtual tabletops, with a real WebSocket client and the script of the Foundry module. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import Database from 'better-sqlite3'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'
import { createConnection } from '../integrations/foundry-tenebrisona/scripts/connection.mjs'

let dir, vite, app, port, choices
const closers = []

/** A tabletop that writes every message down. */
async function connect(token) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/v1/ws`)
  const messages = []
  const closed = new Promise((resolve) => socket.addEventListener('close', ({ code }) => resolve(code)))
  socket.addEventListener('message', ({ data }) => messages.push(JSON.parse(data)))
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve)
    socket.addEventListener('error', () => reject(new Error('refused')))
  })
  closers.push(() => socket.close())
  socket.send(JSON.stringify({ type: 'auth', token, client: 'Mesa de teste' }))
  let id = 0
  return {
    messages, closed, socket,
    /** The answer to one event. */
    send: async (event) => {
      const mine = ++id
      socket.send(JSON.stringify({ ...event, requestId: mine }))
      return waitFor(async () => messages.find((message) => message.id === mine), `the answer to ${event.type}`)
    },
    state: () => messages.findLast(({ type }) => type === 'state')?.state,
    lobby: () => messages.findLast(({ type }) => type === 'lobby')?.lobby
  }
}
const readToken = () => {
  const db = new Database(join(dir, 'data', 'tenebrisona.db'), { readonly: true })
  try {
    return db.prepare("SELECT value FROM settings WHERE key = 'vtt_token'").get().value
  } finally {
    db.close()
  }
}
const session = () => app.evaluate(async () => {
  const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
  const { useMythosStore } = await import('/src/state/mythos.store.ts')
  const { level, isPushing, lastPush, isVacuum } = useMythosStore.getState()
  return { people: useInvestigatorsStore.getState().investigators, level, isPushing, lastPush, isVacuum }
})
const events = () => app.evaluate(async () => {
  const { useSessionLogStore } = await import('/src/features/investigations/session-log.store.ts')
  await useSessionLogStore.getState().flush()
  return (await window.api.getSessionLog(1)).map(({ event_type }) => event_type)
})
const ctrlZ = async () => {
  const event = { key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 }
  await app.send('Input.dispatchKeyEvent', { ...event, type: 'rawKeyDown' })
  await app.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
}

let isDefaultTaken
before(async () => {
  dir = createDataDir()
  choices = join(dir, 'choices.json')
  port = await new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
  isDefaultTaken = await fetch('http://127.0.0.1:6768/api/v1/status').then(() => true, () => false)
  vite = await startVite()
  app = await launchApp(join(dir, 'data'), { openFrom: choices })
  await app.evaluate(async () => {
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    for (const character_name of ['Harvey Walters', 'Irene Castro']) {
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
  })
  await app.reload()
})
after(async () => {
  closers.forEach((close) => close())
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('it is closed until the Keeper turns it on, and the page never sees the token', async () => {
  // The Tenebrisona of who runs the tests may be open, with its own bridge
  if (!isDefaultTaken) await assert.rejects(fetch('http://127.0.0.1:6768/api/v1/status'))
  await app.click('Configurações')
  await app.click('Mesa Conectada', '.settings-tabs')
  await app.waitForText('Integração VTT')
  await app.waitForText('Desligada')
  await app.fill('#settings-vtt-port', port)
  await app.press('Enter', 'Enter', 13)
  await sleep(300)
  await assert.rejects(fetch(`http://127.0.0.1:${port}/api/v1/status`))
  await app.evaluate(() => document.getElementById('settings-vtt-enabled').click())
  await app.waitForText('Aguardando VTT')

  const token = readToken()
  assert.match(token, /^[\w-]{32}$/)
  const seen = await app.evaluate(async () => JSON.stringify(await window.api.getSettings()) + document.body.innerHTML)
  assert.ok(!seen.includes(token))
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/v1/status`)).status, 401)
})

test('a wrong token is sent away, and the right one shows in the settings', async () => {
  assert.equal(await (await connect('wrong')).closed, 1008)
  const table = await connect(readToken())
  await app.waitForText('Conectado — Mesa de teste')
  assert.equal(table.state(), null)
  assert.equal((await table.send({ type: 'mythos.level', level: 2 })).error, 'no_session')
  table.socket.close()
  await app.waitForText('Aguardando VTT')
})

test('the tabletop opens an investigation that the app has', async () => {
  const table = await connect(readToken())
  await waitFor(async () => table.lobby()?.investigations.length > 0, 'the investigations')
  const { id, title } = table.lobby().investigations.find(({ title }) => title === 'A Casa Corbitt')
  assert.equal(table.lobby().activeInvestigation, null)
  assert.equal((await table.send({ type: 'investigation.open', id: 9999 })).error, 'unknown_investigation')
  assert.equal((await table.send({ type: 'investigation.open', id })).type, 'ack')
  await waitFor(async () => table.lobby().activeInvestigation?.title === title, 'the app to open it')
  await waitFor(async () => table.state()?.investigation.id === id, 'its session')
  table.socket.close()
  // The tests below open the app again by hand
  await app.reload()
  await app.click('Configurações')
  await app.click('Mesa Conectada', '.settings-tabs')
})

test('the module for Foundry is written to the chosen folder, without the token', async () => {
  writeFileSync(choices, JSON.stringify([dir]))
  await app.click('Exportar módulo Foundry VTT')
  await app.waitForText('Módulo gravado em')
  const folder = join(dir, 'tenebrisona-vtt')
  const manifest = JSON.parse(readFileSync(join(folder, 'module.json'), 'utf8'))
  assert.equal(manifest.id, 'tenebrisona-vtt')
  assert.ok(existsSync(join(folder, manifest.styles[0])))
  for (const path of manifest.esmodules) {
    assert.ok(existsSync(join(folder, path)), path)
    assert.ok(!readFileSync(join(folder, path), 'utf8').includes(readToken()))
  }
})

test('a loss from the tabletop is a click of the Keeper: shock, INT, timeline and Ctrl+Z', async () => {
  await app.press('Escape', 'Escape', 27)
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Harvey Walters')
  const table = await connect(readToken())
  await waitFor(async () => table.state()?.investigators.length === 2, 'the state of the session')

  const Harvey = { externalId: 'Actor.abc', characterName: 'HARVEY  walters' }
  assert.equal((await table.send({ type: 'sanity.loss', points: 5, ...Harvey })).type, 'ack')
  await waitFor(async () => (await session()).people[0].mind.phase.name === 'int_check', 'the INT roll')
  assert.equal((await session()).people[0].sanity, 55)
  assert.equal((await session()).people[1].sanity, 60)
  await app.waitForText('INT passou')
  await waitFor(async () => table.state().investigators[0].phase === 'int_check', 'the tabletop to know')
  assert.ok((await events()).includes('sanity_change'))

  await ctrlZ()
  await waitFor(async () => (await session()).people[0].sanity === 60, 'the loss to be undone')
  assert.equal((await session()).people[0].mind.phase.name, 'sane')
  await waitFor(async () => table.state().investigators[0].sanity === 60, 'the tabletop to know')

  // Paired now: the actor is enough, whatever its name is
  assert.equal((await table.send({ type: 'sanity.loss', points: 5, externalId: 'Actor.abc' })).type, 'ack')
  await table.send({ type: 'sanity.int_check', passed: true, externalId: 'Actor.abc' })
  await table.send({ type: 'sanity.bout', kind: 'flee', rounds: 4, externalId: 'Actor.abc' })
  await waitFor(async () => (await session()).people[0].mind.phase.name === 'bout', 'the bout')
  assert.deepEqual((await session()).people[0].mind.phase.bout, { kind: 'flee', rounds: 4 })
  await table.send({ type: 'sanity.bout_end', externalId: 'Actor.abc' })
  await waitFor(async () => (await session()).people[0].mind.phase.name === 'latent', 'the end of the bout')

  // What is wrong changes nothing
  for (const wrong of [{ type: 'sanity.loss', points: 1000, ...Harvey }, { type: 'sanity.loss', points: 5 }, { type: 'constructor' }]) {
    assert.equal((await table.send(wrong)).error, 'invalid_event')
  }
  assert.equal((await session()).people[0].sanity, 55)
  table.socket.close()
})

test('the script of the Foundry module pushes a roll and moves the Mythos Meter', async () => {
  const seen = []
  let state
  const foundry = createConnection({ port, token: readToken(), client: 'Foundry VTT 13', moduleVersion: '1.0.0', onState: (next) => { state = next }, onStatus: (status) => seen.push(status) })
  closers.push(() => foundry.close())
  await waitFor(async () => state && foundry.isConnected, 'the module to connect')
  await foundry.send({ type: 'roll.push_start' })
  await waitFor(async () => (await session()).isPushing, 'the suspense')
  await waitFor(async () => state.isPushing, 'the module to know')
  await foundry.send({ type: 'roll.push_end', result: 'fail' })
  await waitFor(async () => (await session()).lastPush === 'fail', 'the result')
  await foundry.send({ type: 'mythos.level', level: 3 })
  await waitFor(async () => (await session()).level === 3, 'the level')
  await foundry.send({ type: 'mythos.level', level: 1 })
  await waitFor(async () => (await session()).level === 1, 'the level to come back')
  assert.ok((await events()).includes('push_roll_fail'))
  assert.deepEqual(seen, ['connected'])
  assert.equal((await app.evaluate(() => window.api.getVttStatus())).hasOutdatedModule, true)
  foundry.close()
})

test('a character that is only in the tabletop is imported by the Keeper, and never alone', async () => {
  const table = await connect(readToken())
  await waitFor(async () => table.state(), 'the state')
  const names = async () => (await session()).people.map(({ character_name }) => character_name)
  const before = await names()
  await table.send({
    type: 'party.sync',
    members: [
      { externalId: 'Actor.irene', characterName: 'Irene Castro', sanity: 60 },
      { externalId: 'Actor.lia', characterName: 'Lia Prado', sanity: 47, mythos: 6, playerName: 'Rui' },
      { externalId: 'Actor.old', characterName: 'Harvey W.', sanity: 30 }
    ]
  })
  assert.deepEqual(await names(), before)
  await app.click('Preparo', '.session-modes')
  await app.click('Investigadores')
  const button = () => app.evaluate(() => [...document.querySelectorAll('.investigators-bar button')].find((node) => node.textContent.includes('Importar elenco'))?.textContent ?? null)
  await waitFor(async () => (await button()) === 'Importar elenco do VTT (2)', 'the button')
  await app.evaluate(() => [...document.querySelectorAll('.investigators-bar button')].find((node) => node.textContent.includes('Importar elenco')).click())
  await waitFor(() => app.evaluate(() => document.querySelectorAll('.party-list li').length === 2), 'the list')
  assert.deepEqual(await names(), before)
  await app.evaluate(() => {
    const select = document.querySelectorAll('.party-list select')[1]
    const option = [...select.options].find(({ textContent }) => textContent.includes('Harvey Walters'))
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, option.value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await app.evaluate(() => document.querySelector('dialog .is-primary').click())
  await waitFor(async () => (await names()).length === before.length + 1, 'the new investigator')
  const { people } = await session()
  const lia = people.find(({ character_name }) => character_name === 'Lia Prado')
  assert.deepEqual([lia.sanity, lia.mind.mythos, lia.player_name, lia.external_id], [47, 6, 'Rui', 'Actor.lia'])
  assert.equal(people.find(({ character_name }) => character_name === 'Harvey Walters').external_id, 'Actor.old')
  await waitFor(async () => (await button()) === null, 'the button to leave')
  table.socket.close()
  await app.click('Ao Vivo', '.session-modes')
})

test('HTTP takes the same events', async () => {
  const post = (body, token = readToken()) => fetch(`http://127.0.0.1:${port}/api/v1/event`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  })
  assert.equal((await post({ type: 'mythos.vacuum', active: true })).status, 202)
  await waitFor(async () => (await session()).isVacuum, 'the vacuum')
  assert.equal((await post({ type: 'mythos.vacuum', active: false })).status, 202)
  await waitFor(async () => !(await session()).isVacuum, 'the end of the vacuum')
  assert.equal((await post({ type: 'mythos.vacuum', active: true }, 'wrong')).status, 401)
  assert.equal((await session()).isVacuum, false)
})

test('a tabletop that comes or goes moves nothing in Ao Vivo', async () => {
  const places = () => app.evaluate(() => {
    const panel = document.querySelector('.module-panel')
    return {
      scrolls: panel.scrollHeight > panel.clientHeight || document.documentElement.scrollHeight > innerHeight,
      boxes: [...document.querySelectorAll('.feature-session :is(button, input, select)')].map((node) => {
        const { x, y, width, height } = node.getBoundingClientRect()
        return `${node.textContent} ${x} ${y} ${width} ${height}`
      })
    }
  })
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(400)
    const alone = await places()
    assert.equal(alone.scrolls, false)
    const table = await connect(readToken())
    await waitFor(async () => table.state(), 'the state')
    await sleep(200)
    assert.deepEqual(await places(), alone)
    table.socket.close()
    await table.closed
    await sleep(200)
    assert.deepEqual(await places(), alone)
  }
})

test('a chase goes from its start to its end, and the tabletop follows it', async () => {
  const table = await connect(readToken())
  await waitFor(async () => table.state(), 'the state')
  const { level } = await session()
  const chaseIs = (expected, what) => waitFor(async () => {
    const { chase } = table.state()
    return Object.entries(expected).every(([key, value]) => chase[key] === value)
  }, what)
  const send = async (event) => assert.equal((await table.send(event)).type, 'ack')

  await send({ type: 'chase.start', role: 'flee', style: 'vehicle', distance: 3 })
  await chaseIs({ isActive: true, role: 'flee', style: 'vehicle', distance: 3, round: 1 }, 'the chase')
  await send({ type: 'chase.distance', delta: 1 })
  await chaseIs({ distance: 4 }, 'one step away')
  await send({ type: 'chase.distance', distance: 2 })
  await chaseIs({ distance: 2 }, 'the new distance')
  assert.equal((await table.send({ type: 'chase.distance', delta: 1, distance: 2 })).error, 'invalid_event')
  await send({ type: 'chase.obstacle', result: 'failed', movesDistance: true })
  await chaseIs({ distance: 1 }, 'the obstacle')
  await send({ type: 'chase.end', outcome: 'escaped' })
  await chaseIs({ isActive: false, round: 0 }, 'the end')
  assert.equal((await session()).level, level)
  table.socket.close()
})

test('turning it off sends the tabletops away and closes the port', async () => {
  const table = await connect(readToken())
  await waitFor(async () => table.state(), 'the state')
  await app.evaluate(() => window.api.configureVtt({ enabled: false }))
  assert.equal(await table.closed, 1001)
  await assert.rejects(fetch(`http://127.0.0.1:${port}/api/v1/status`))
  assert.deepEqual(app.problems, [])
  assert.ok(!app.output.join('').includes(readToken()))
})
