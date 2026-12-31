/** At the edge of death: the rolls in the place of the numbers, one heart for the table, and the same rolls in the phone. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'
import { openPhone } from './phone.mjs'

let dir, vite, app, phone
const shot = (name, of = app) => process.env.E2E_SHOTS && of.screenshot(join(process.env.E2E_SHOTS, `vital-${name}.png`))
const life = () => app.evaluate(async () => {
  const { status, vital, held_rounds } = (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators[0]
  return `${status} ${vital} ${held_rounds}`
})
const isHeard = () => app.evaluate(async () => (await import('/src/audio/DeathVigil.ts')).DeathVigil.isPlaying())
/** Where everything is, but the numbers of the losses, whose place is the one that changes hands. */
const places = () => app.evaluate(() => {
  const panel = document.querySelector('.module-panel')
  return {
    scrolls: panel.scrollHeight > panel.clientHeight,
    boxes: [...document.querySelectorAll('.feature-session :is(button, input, select)')].filter((node) => !node.closest('.loss-grid, .vital-rolls')).map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [x, y, width, height].map(Math.round).join(' ')
    })
  }
})
const tap = (text) => waitFor(() => phone.evaluate((text) => {
  const button = [...document.querySelectorAll('.page button')].find((node) => node.textContent === text && !node.disabled && node.checkVisibility())
  button?.click()
  return button !== undefined
}, text), `"${text}" in the phone`)

before(async () => {
  process.env.TENEBRISONA_WHISPER_ADDRESS = '127.0.0.1'
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async () => {
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    for (const character_name of ['Harvey Walters', 'Irene Castro']) {
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
  })
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
})
after(async () => {
  await phone?.kill()
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

for (const [width, height] of [[800, 600], [1280, 720]]) {
  test(`${width}x${height}: who falls takes the place of the numbers, and moves nothing`, async () => {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(400)
    const well = await places()
    assert.equal(well.scrolls, false)
    await app.click('Harvey Walters está à beira da morte')
    await waitFor(async () => (await life()) === 'alive dying 0', 'the fall')
    assert.equal(await isHeard(), true)
    assert.deepEqual(await places(), well)
    await app.click('CON passou')
    await waitFor(async () => (await life()) === 'alive dying 1', 'the round')
    await shot(`dying-${width}`)
    // Unconscious, they lose nothing by the other field either
    assert.equal(await app.evaluate(() => {
      const input = document.querySelector('.loss-other input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '3')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return new Promise((resolve) => requestAnimationFrame(() => {
        const { disabled } = document.querySelector('.loss-other button[type=submit]')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        resolve(disabled)
      }))
    }), true)
    // The first touch only asks
    await app.click('CON falhou')
    assert.equal(await life(), 'alive dying 1')
    await shot(`confirm-${width}`)
    await app.click('Primeiros Socorros deu certo')
    await waitFor(async () => (await life()) === 'alive stable 0', 'the first aid')
    assert.equal(await isHeard(), false)
    assert.deepEqual(await places(), well)
    await app.click('Medicina deu certo')
    await waitFor(async () => (await life()) === 'alive well 0', 'the medicine')
  })
}

test('the player rolls in the phone, and the Keeper can go back on the death', async () => {
  const link = await app.evaluate(async () => {
    const { useWhisperStore } = await import('/src/state/whisper.store.ts')
    await useWhisperStore.getState().open(1)
    return useWhisperStore.getState().status.seats[0].joinUrl
  })
  phone = await openPhone(link)
  await phone.tapConnect()
  await phone.waitForState('connected')
  await app.click('Harvey Walters está à beira da morte')
  await tap('Passei em CON')
  await waitFor(async () => (await life()) === 'alive dying 1', 'the round')
  await sleep(1800)
  await shot('phone', phone)
  await tap('Falhei em CON')
  assert.equal(await life(), 'alive dying 1')
  await tap('Sim, meu coração parou')
  await waitFor(async () => (await life()) === 'dead dying 1', 'the death')
  await app.waitForText('Harvey Walters falhou em CON e morreu, pelo celular')
  assert.equal(await isHeard(), false)
  await shot('dead')
  await app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().setDead(1, false))
  await waitFor(isHeard, 'the heart to come back', 6000)
  const saved = await app.evaluate(async () => (await window.api.getInvestigators(1))[0])
  assert.equal(saved.vital, 'dying')
  assert.equal(saved.held_rounds, 1)
  await app.click('Preparo', '.session-modes')
  await app.click('Investigadores', '.session-tabs')
  await sleep(400)
  await shot('prep')
  assert.deepEqual(phone.problems, [])
  assert.deepEqual(app.problems, [])
})
