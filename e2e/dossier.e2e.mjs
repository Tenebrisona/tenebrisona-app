/** The dossier over Ao Vivo: it covers the stage and nothing else, moves no control, and leaves the keys of the session on. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const TITLE = 'Os Sonhos na Casa da Bruxa'
const PARAGRAPH = 'O zelador ouve passos no forro, e ninguém mora lá há anos. '.repeat(8)
const NOTES = `Walter ainda não sabe do ângulo.\n\n# Pistas\n- A chave do porão\n- O diário rasgado\n${PARAGRAPH}\n\n# Quem é quem\n${PARAGRAPH}\n\n# O final\nO sino toca às três.`
const SIZES = [[800, 600], [1280, 720], [1920, 1080]]
const J = ['j', 'KeyJ', 74]

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `dossier-${name}.png`))
const setSize = async (width, height) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
}
const isOpen = () => app.evaluate(() => document.querySelector('.live-dossier') !== null)
const opens = () => waitFor(isOpen, 'the dossier')
const closes = () => waitFor(async () => !(await isOpen()), 'the dossier to close')
const saved = () => app.evaluate(async () => (await window.api.getInvestigations())[0].notes)
const level = () => app.evaluate(async () => (await import('/src/state/mythos.store.ts')).useMythosStore.getState().level)
const vacuum = (type) => app.evaluate(async (type) => (await import('/src/state/mythos.store.ts')).useMythosStore.getState().dispatch({ type }), type)
const scene = () => app.evaluate(async () => (await import('/src/features/soundboard/scene-player.ts')).useScenePlayer.getState().running?.scene.name ?? null)
const focused = () => app.evaluate(() => document.activeElement.className)
const boxes = () => app.evaluate(() => [...document.querySelectorAll('.feature-session :is(button, input, select)')]
  .filter((node) => node.checkVisibility() && !node.closest('.live-dossier'))
  .map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return `${node.getAttribute('aria-label') ?? node.textContent}: ${[x, y, width, height].join(' ')}`
  }))

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  writeTone(join(dir, 'tone.wav'), { seconds: 1, amplitude: 0.1, sampleRate: 8000 })
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async (path, title, notes) => {
    const { asset } = await window.api.importAsset({ title: 'Sino', type: 'sfx', file_path: path })
    const { id: investigation_id } = await window.api.createInvestigation({ title, type: 'campaign', notes })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    await window.api.createInvestigator({ investigation_id, character_name: 'Walter Gilman', player_name: 'Ana', status: 'alive', mind })
    await window.api.createScene({ investigation_id, name: 'O forro', notes: 'Só quando alguém subir a escada.', steps: [{ delay_ms: 90_000, kind: 'effect', asset_id: asset.id }] })
  }, join(dir, 'tone.wav').replaceAll('\\', '/'), TITLE, NOTES)
  await app.reload()
  await app.click('Investigações')
  await app.click(`Abrir ${TITLE}`)
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => app.evaluate(() => document.querySelector('.scene-button') !== null && document.querySelector('.sfx-button') !== null), 'the data')
  await sleep(500)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: it lies on the stage alone, and moves nothing`, async () => {
    await setSize(width, height)
    const before = await boxes()
    await shot(`${width}-closed`)
    await app.press(...J)
    await opens()
    await sleep(150)
    await shot(`${width}-open`)
    assert.deepEqual(await boxes(), before)
    const problems = await app.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      const [panel, stage] = [box('.live-dossier'), box('.station.is-stage')]
      const reader = document.querySelector('.dossier-reader')
      const problems = ['left', 'right', 'top', 'bottom'].filter((side) => Math.abs(panel[side] - stage[side]) > 1)
      for (const node of document.querySelectorAll('.live-dossier :is(button, input)')) {
        const { left, right, top, bottom, width, height } = node.getBoundingClientRect()
        const name = node.getAttribute('aria-label') ?? node.textContent
        if (width < 44 || height < 44) problems.push(`small: ${name}`)
        if (!node.closest('.notes-index') && (left < panel.left || right > panel.right || top < panel.top || bottom > panel.bottom)) problems.push(`cut: ${name}`)
      }
      if (reader.clientHeight < 150) problems.push(`only ${reader.clientHeight}px to read`)
      if (reader.scrollWidth > reader.clientWidth) problems.push('the text scrolls sideways')
      return problems
    })
    assert.deepEqual(problems, [])
    await vacuum('vacuum_started')
    await sleep(150)
    await shot(`${width}-vacuum`)
    assert.deepEqual((await boxes()).map((line) => line.replace(/^.*: /, '')), before.map((line) => line.replace(/^.*: /, '')), 'the Vácuo moved something')
    assert.ok(await app.evaluate(() => {
      const signal = document.querySelector('.session-vacuum')
      const button = signal.closest('button')
      return signal.textContent === 'Vácuo ativo' && button.scrollWidth <= button.clientWidth
    }), 'the Vácuo is cut')
    await vacuum('vacuum_ended')
    await app.press(...J)
    await closes()
  })
}

test('the name of the investigation opens it, and a title goes to its section', async () => {
  await setSize(800, 600)
  await app.click(`Dossiê de ${TITLE}`)
  await opens()
  await app.click('O final', '.notes-index')
  assert.ok(await app.evaluate(() => {
    const reader = document.querySelector('.dossier-reader').getBoundingClientRect()
    const title = [...document.querySelectorAll('.dossier-reader h4')].at(-1).getBoundingClientRect()
    return title.top >= reader.top && title.bottom <= reader.bottom
  }), 'the section is out of sight')
  await setSize(1280, 720)
})

test('the keys and the other stations work while it is open, and Esc closes it before the scene', async () => {
  await app.press('w', 'KeyW', 87)
  assert.equal(await level(), 2)
  await app.press('F1', 'F1', 112)
  assert.equal(await scene(), 'O forro')
  await app.waitForText('Só quando alguém subir a escada.')
  await shot('scene-notes')
  await app.click('Walter Gilman', '.sanity-list')
  assert.ok(await isOpen(), 'a click on the Sanity closed it')
  await app.press('Escape', 'Escape', 27)
  await closes()
  assert.equal(await scene(), 'O forro')
  await app.press('Escape', 'Escape', 27)
  assert.equal(await scene(), null)
})

test('a quick note goes to the end, and the next key is of the session again', async () => {
  await app.press(...J)
  await opens()
  await app.fill('.dossier-jot input', 'Ana mentiu sobre a jaula')
  await app.press(...J)
  assert.ok(await isOpen(), 'typing a J closed it')
  await app.press('Escape', 'Escape', 27)
  await closes()
  await app.press(...J)
  await opens()
  assert.equal(await app.evaluate(() => document.querySelector('.dossier-jot input').value), 'Ana mentiu sobre a jaulaj', 'what was not added yet is lost')
  await app.fill('.dossier-jot input', 'Ana mentiu')
  await app.press('Enter', 'Enter', 13)
  await waitFor(async () => (await saved()) !== NOTES, 'the note')
  assert.match((await saved()).slice(NOTES.length), /^\n\n# Anotado ao vivo\n\[\d\d\/\d\d,? \d\d:\d\d\] Ana mentiu$/)
  await shot('jot')
  assert.equal(await focused(), 'dossier-reader')
  await app.press('e', 'KeyE', 69)
  assert.equal(await level(), 3)
})

test('editing starts at the end of the text, and what is written is saved', async () => {
  await app.click('Editar', '.live-dossier')
  await waitFor(() => app.evaluate(() => document.activeElement.matches('.live-dossier textarea')), 'the text')
  await app.send('Input.insertText', { text: '\nFim da noite.' })
  await waitFor(async () => (await saved()).endsWith('Ana mentiu\nFim da noite.'), 'the text saved')
  await shot('edit')
  await app.press('Escape', 'Escape', 27)
  await closes()
})

test('Preparo has the same text, with a way to each section', async () => {
  await app.click('Preparo', '.session-modes')
  await app.click('Dossiê', '.session-tabs')
  for (const [width, height] of SIZES) {
    await setSize(width, height)
    await app.evaluate(() => {
      document.querySelector('.dossier textarea').scrollTop = 0
    })
    await app.click('O final', '.notes-index')
    const { value, start, scrolled, fits } = await app.evaluate(() => {
      const { value, selectionStart, scrollTop, scrollHeight, clientHeight } = document.querySelector('.dossier textarea')
      return { value, start: selectionStart, scrolled: scrollTop > 0, fits: scrollHeight <= clientHeight }
    })
    assert.ok(value.slice(start).startsWith('# O final'))
    assert.ok(scrolled || fits, `the section is out of sight at ${width}`)
    await shot(`prep-${width}`)
  }
  assert.deepEqual(app.problems, [])
})
