/** The epilogue: the dice show what they do before it counts, and the end of the chapter leaves the minds at rest. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `epilogue-${name}.png`))
const minds = () => app.evaluate(async () =>
  (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators.map(({ sanity, vital, mind }) => `${sanity} ${mind.phase.name} ${mind.dayLoss} ${vital}`))
/** Types in the die of this place, as a person does. */
const type = (index, value) => app.evaluate((index, value) => {
  const input = document.querySelectorAll('.epilogue-die input')[index]
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value))
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, index, value)
const outcome = () => app.evaluate(() => document.querySelector('.epilogue-outcome').innerText.replace(/\s+/g, ' '))
/** The signs beside each name. */
const marks = () => app.evaluate(() => [...document.querySelectorAll('.epilogue-people li')].map((node) =>
  [...node.querySelectorAll('.epilogue-mark')].map(({ title }) => title).join(', ')))
const layout = () => app.evaluate(() => {
  const modal = document.querySelector('.epilogue')
  const { left, right, top, bottom } = modal.getBoundingClientRect()
  return {
    isInside: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight,
    overflows: modal.scrollWidth > modal.clientWidth,
    small: [...modal.querySelectorAll('button')].filter((node) => node.getBoundingClientRect().height < 40).map((node) => node.textContent)
  }
})

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async () => {
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'campaign', notes: '' })
    const mind = (sanity, dayLoss, phase) => ({ sanity, mythos: 0, dayStart: sanity + dayLoss, dayLoss, phase })
    const add = (character_name, mind, more) => window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: mind.phase.name === 'sane' ? 'alive' : 'insane', mind, ...more })
    await add('Harvey Walters', mind(48, 12, { name: 'latent', insanity: { type: 'indefinite' } }))
    await add('Irene Castro', mind(61, 6, { name: 'latent', insanity: { type: 'temporary', hours: 4 } }), { vital: 'stable', held_rounds: 0 })
    await add('Otto Brandt', mind(0, 3, { name: 'permanent' }))
    const log = (event_type, payload) => ({ investigation_id, event_type, payload_json: JSON.stringify(payload), timestamp: new Date().toISOString() })
    await window.api.logEvent([
      log('sanity_change', { investigatorId: 1, name: 'Harvey Walters', from: 60, to: 48 }),
      log('madness_triggered', { investigatorId: 1, name: 'Harvey Walters', kind: 'flee', rounds: 3 })
    ])
  })
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Investigadores', '.session-tabs')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

for (const [width, height] of [[800, 600], [1280, 720]]) {
  test(`${width}x${height}: everything fits, and the window does not jump`, async () => {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await app.click('Epílogo')
    await app.waitForText('Neste capítulo: perdeu 12 pontos, 1 surto.')
    await sleep(300)
    await shot(`reward-${width}`)
    assert.deepEqual(await marks(), ['Insanidade indefinida', '', ''])
    for (const practice of ['Internação', 'Autoajuda', 'Cuidado particular']) {
      await app.click(practice)
      assert.deepEqual(await layout(), { isInside: true, overflows: false, small: [] }, practice)
    }
    await type(0, 40)
    await type(1, 3)
    await type(2, 12)
    assert.match(await outcome(), /48 51 Recupera 3 pontos\. A insanidade indefinida termina/)
    await shot(`care-${width}`)
    // Another first roll does not keep the ones that came after it
    await type(0, 98)
    assert.match(await outcome(), /O resultado aparece aqui/)
    assert.deepEqual(await layout(), { isInside: true, overflows: false, small: [] })
    await app.click('Continuar depois')
    assert.deepEqual((await minds())[0], '48 latent 12 well')
  })
}

test('applies what the dice said, and closes the chapter', async () => {
  await app.click('Epílogo')
  await app.click('Rolar')
  await app.click('Aplicar a Harvey Walters')
  await waitFor(async () => Number((await minds())[0].split(' ')[0]) > 48, 'the reward')
  const rewarded = Number((await minds())[0].split(' ')[0])
  await app.waitForText('feito')
  assert.deepEqual(await marks(), ['Insanidade indefinida, feito', '', ''])
  await app.click('Cuidado particular')
  await type(0, 40)
  await type(1, 1)
  await type(2, 1)
  await app.click('Aplicar a Harvey Walters')
  await waitFor(async () => (await minds())[0] === `${rewarded + 1} sane 0 well`, 'the cure')
  await sleep(300)
  await shot('cured')
  await app.click('Otto Brandt 0')
  await app.waitForText('não tem tratamento')
  await shot('permanent')
  await app.click('Encerrar o capítulo')
  await app.waitForText('Não dá para desfazer')
  await shot('closing')
  await app.click('Encerrar', '.epilogue-closing')
  await waitFor(async () => (await minds())[1] === '61 sane 0 well', 'the good sleep')
  await app.click('Linha do tempo', '.session-tabs')
  await app.waitForText('Fim do capítulo')
  await app.waitForText('cuidado particular, e a insanidade indefinida terminou')
  await app.click('Investigadores', '.session-tabs')
  await app.click('Epílogo')
  await app.waitForText('Neste capítulo, nada abalou Harvey Walters.')
  assert.deepEqual(await marks(), ['', '', ''])
  await app.click('Continuar depois')
})

test('when nobody survives, the chapter can still be closed', async () => {
  await app.evaluate(async () => {
    const { investigators, setDead } = (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState()
    for (const { id } of investigators) setDead(id, true)
  })
  await app.click('Epílogo')
  await app.waitForText('Ninguém sobreviveu a este capítulo.')
  assert.equal(await app.evaluate(() => document.querySelector('.epilogue-people')), null)
  await sleep(300)
  await shot('nobody')
  await app.click('Encerrar o capítulo')
  await app.waitForText('Não dá para desfazer')
  await app.click('Encerrar', '.epilogue-closing')
  await waitFor(() => app.evaluate(() => document.querySelector('dialog[open]') === null), 'the window to close')
  assert.deepEqual(app.problems, [])
})
