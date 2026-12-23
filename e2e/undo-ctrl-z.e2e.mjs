/** Ctrl+Z takes back the last loss, except while a text is typed or a modal is open. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite } from './driver.mjs'

let dir, vite, app
const points = () => app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators[0].sanity)
const ctrlZ = async () => {
  const event = { key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 }
  await app.send('Input.dispatchKeyEvent', { ...event, type: 'rawKeyDown' })
  await app.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async () => {
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    await window.api.createInvestigator({ investigation_id, character_name: 'Harvey', player_name: 'Ana', status: 'alive', mind })
  })
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Harvey')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('in Ao Vivo, but not inside a field', async () => {
  await app.click('Perder 1')
  await app.click('Perder 2')
  await app.evaluate(() => document.querySelector('.loss-other input').focus())
  await ctrlZ()
  assert.equal(await points(), 57)
  await app.evaluate(() => document.activeElement.blur())
  await ctrlZ()
  assert.equal(await points(), 59)
})

test('also with the single keys turned off', async () => {
  const setMode = (mode) => app.evaluate(async (mode) => {
    await (await import('/src/state/shortcuts.store.ts')).useShortcutsStore.getState().setMode(mode)
  }, mode)
  for (const mode of ['alt', 'off']) {
    await setMode(mode)
    await app.click('Perder 1')
    assert.equal(await points(), 58)
    await ctrlZ()
    assert.equal(await points(), 59)
  }
  await setMode('on')
})

test('in Preparo, but not with a modal open', async () => {
  await app.click('Preparo', '.session-modes')
  await app.click('Encerrar o dia de jogo')
  await ctrlZ()
  assert.equal(await points(), 59)
  await app.click('Cancelar')
  await ctrlZ()
  assert.equal(await points(), 60)
  assert.deepEqual(app.problems, [])
})
