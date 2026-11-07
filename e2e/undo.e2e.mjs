/** A loss of Sanity taken back: the points, the insanity, the sound, the database and the timeline. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const PEOPLE = [['Joana Prado de Albuquerque e Vasconcelos', 80], ['Harvey Walters', 60], ['Dr. Armitage', 34], ['Padre Iwanicki', 60], ['Joe Mazurewicz', 66], ['Prof. Upham', 49]]
const SIZES = [[800, 600], [1280, 720]]
const UNDO = 'Desfazer última perda'

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `undo-${name}.png`))
const setSize = async ([width, height]) => {
  await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  // The panel follows the window with a transition
  await sleep(1000)
}
const saved = () => app.evaluate(() => window.api.getInvestigators(1))
const button = () => app.evaluate(() => {
  const node = document.querySelector('.undo-loss button')
  return { text: node.getAttribute('aria-label'), isOff: node.getAttribute('aria-disabled') === 'true' }
})
/** The loudest sample at the speakers over some seconds. */
const listen = (seconds) => app.evaluate(async (seconds) => {
  const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
  await AudioEngine.resume()
  const analyser = new AnalyserNode(AudioEngine.ctx, { fftSize: 32768 })
  AudioEngine.output.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  let peak = 0
  for (let i = 0; i < seconds * 4; i++) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    analyser.getFloatTimeDomainData(samples)
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  }
  AudioEngine.output.disconnect(analyser)
  return peak
}, seconds)

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'), { saveTo: dir })
  await app.evaluate(async (people) => {
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    for (const [character_name, sanity] of people) {
      const mind = { sanity, mythos: 0, dayStart: sanity, dayLoss: 0, phase: { name: 'sane' } }
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: 'alive', mind })
    }
  }, PEOPLE)
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Harvey Walters')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('one click takes back the loss, its bout and the sound of it', async () => {
  const start = await saved()
  assert.equal((await button()).isOff, true)
  await app.click('Harvey Walters', '.sanity-list')
  await app.click('Perder 10')
  await app.click('INT passou')
  await app.evaluate(() => {
    const select = document.querySelector('.bout-controls select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'violence')
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await app.click('Iniciar surto')
  await waitFor(async () => (await saved())[1].mind.phase.name === 'bout', 'the bout to be saved')
  const during = await listen(2)
  assert.ok(during > 0.1, `the bout is not heard: ${during}`)

  // Somebody else is chosen now: the button still says whose loss it is
  await app.click('Dr. Armitage', '.sanity-list')
  assert.deepEqual(await button(), { text: `${UNDO}: 10 pontos de Harvey Walters`, isOff: false })
  await app.click(UNDO)
  await waitFor(async () => (await saved())[1].sanity === 60, 'the correction to be saved')
  assert.deepEqual(await saved(), start)
  assert.equal((await button()).isOff, true)
  assert.equal(await app.evaluate(() => document.activeElement.closest('.undo-loss') !== null), true, 'the focus was lost')
  // The sound fades for 1.5 s, and the meter looks 0.7 s back
  await sleep(3000)
  const after = await listen(1)
  assert.ok(after < 0.001, `the bout is still heard: ${after}`)
})

test('a loss of two digits does not make the button grow', async () => {
  const measure = () => app.evaluate(() => [...document.querySelectorAll('.loss-other :is(input, button)')].map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    // From the column: a click by the driver may scroll the whole page
    const rail = document.querySelector('.sanity-rail').getBoundingClientRect()
    return [x - rail.x, y - rail.y, width, height].map((value) => value.toFixed(1)).join(' ')
  }))
  for (const size of SIZES) {
    await setSize(size)
    const before = await measure()
    await app.click('Prof. Upham', '.sanity-list')
    await app.fill('.loss-other input', 25)
    await app.click('Perder', '.loss-other')
    await shot(`two-digits-${size[0]}`)
    assert.deepEqual(await measure(), before)
    const isCut = await app.evaluate(() => {
      const button = document.querySelector('.undo-loss button')
      return button.scrollWidth > button.clientWidth || button.scrollHeight > button.clientHeight
    })
    assert.equal(isCut, false)
    await app.click(UNDO)
  }
})

test('goes back one loss at a time, and a double click takes only one', async () => {
  for (const [name, amount] of [['Harvey Walters', 1], ['Joana Prado', 2], ['Harvey Walters', 3]]) {
    await app.click(name, '.sanity-list')
    await app.click(`Perder ${amount}`)
  }
  const { x, y } = await app.evaluate(() => {
    const box = document.querySelector('.undo-loss button').getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  for (const clickCount of [1, 2]) {
    for (const type of ['mousePressed', 'mouseReleased']) await app.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount })
  }
  assert.equal((await button()).text, `${UNDO}: 2 pontos de ${PEOPLE[0][0]}`)
  await waitFor(async () => (await saved())[1].sanity === 59, 'the correction to be saved')
})

for (const size of SIZES) {
  test(`${size.join('x')}: the button has its place, and two lines of name have room`, async () => {
    await setSize(size)
    await shot(`live-${size[0]}`)
    const layout = await app.evaluate(() => {
      const box = (node) => node.getBoundingClientRect()
      const rail = box(document.querySelector('.sanity-rail'))
      const undo = box(document.querySelector('.undo-loss button'))
      const list = document.querySelector('.sanity-list')
      const panel = document.querySelector('.module-panel')
      return {
        height: undo.height, left: rail.bottom - undo.bottom, right: rail.right - undo.right, scrolls: list.scrollHeight - list.clientHeight,
        panel: panel.scrollHeight - panel.clientHeight,
        wide: [...document.querySelectorAll('.loss-pad button')].filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.innerText),
        // The points are beside the name, so what counts is the room between them
        gaps: [...document.querySelectorAll('.sanity-pick')].map((pick) => box(pick.querySelector('.sanity-value')).left - box(pick.querySelector('.sanity-name')).right)
      }
    })
    console.log(`  ${JSON.stringify(layout)}`)
    assert.ok(layout.height >= 44 && layout.left >= -0.5 && layout.right >= 0, JSON.stringify(layout))
    assert.deepEqual([layout.panel, layout.scrolls, layout.wide], [0, 0, []])
    assert.ok(layout.gaps.every((gap) => gap >= 3), `the points touch the name: ${layout.gaps}`)
  })
}

test('the timeline and the export keep the loss, and do not count it', async () => {
  await app.click('Pausar')
  await sleep(1200)
  await app.click('Retomar')
  await sleep(1200)
  await app.click('Preparo', '.session-modes')
  for (const size of SIZES) {
    await setSize(size)
    await shot(`prep-${size[0]}`)
  }
  await app.click('Linha do tempo', '.session-tabs')
  await app.waitForText('Exportar tudo')
  const { undone, summary, key } = await app.evaluate(() => ({
    undone: [...document.querySelectorAll('.timeline-events .is-undone')].map((row) => row.cells[2].innerText),
    summary: document.querySelector('.sitting p').innerText,
    key: document.querySelector('.rhythm-key')?.innerText
  }))
  assert.deepEqual(undone, [
    'Harvey Walters perdeu 10 de Sanidade (60 → 50), desfeita',
    'Surto de Harvey Walters: Violência (rodadas: ' + /rodadas: (\d+)/.exec(undone[1])?.[1] + '), desfeito',
    'Prof. Upham perdeu 25 de Sanidade (49 → 24), desfeita',
    'Prof. Upham perdeu 25 de Sanidade (49 → 24), desfeita',
    'Harvey Walters perdeu 3 de Sanidade (59 → 56), desfeita'
  ])
  assert.match(summary, /: 3 pontos de Sanidade perdidos, sem surtos/)
  assert.equal(key, 'Pausa ou tempo fora do Ao Vivo')
  for (const size of SIZES) {
    await setSize(size)
    await shot(`timeline-${size[0]}`)
  }
  await app.click('Markdown')
  await app.waitForText('Linha do tempo salva em')
  const file = readdirSync(dir).find((name) => name.endsWith('.md'))
  const markdown = readFileSync(join(dir, file), 'utf8')
  assert.match(markdown, /perdeu 10 de Sanidade \(60 → 50\), desfeita/)
  assert.match(markdown, /Mudança de Sanidade de Harvey Walters desfeita \(50 → 60\)/)
})

test('a correction by hand ends the history of that investigator', async () => {
  await app.click('Investigadores', '.session-tabs')
  assert.equal((await button()).text, `${UNDO}: 2 pontos de ${PEOPLE[0][0]}`)
  await app.click(`Editar ${PEOPLE[0][0]}`)
  await app.fill('dialog .field:nth-of-type(3) input', 70)
  await app.click('Salvar')
  assert.equal((await button()).text, `${UNDO}: 1 ponto de Harvey Walters`)
  await app.click(UNDO)
  await waitFor(async () => (await saved())[1].sanity === 60, 'the correction to be saved')
  assert.equal((await saved())[0].sanity, 70)
  assert.deepEqual(app.problems, [])
})

test('Ctrl+Z gives the music back at once, not as a slow recovery', async () => {
  await app.evaluate(async () => {
    const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
    const { AudioEngine } = await import('/src/audio/AudioEngine.ts')
    useInvestigatorsStore.getState().setGroupMode('worst')
    // High enough to be gone in the abyss, which lets only the lows pass
    const music = new OscillatorNode(AudioEngine.ctx, { frequency: 3000 })
    music.connect(new GainNode(AudioEngine.ctx, { gain: 0.2 })).connect(AudioEngine.bus.ambientBus)
    music.start()
    window.stopMusic = () => music.stop()
    // The abyss also whispers, and the loss strikes and leaves a tension, louder than what is left of the music
    const { NativeSounds } = await import('/src/audio/NativeSounds.ts')
    NativeSounds.configure(['sanity.whispers_panic', 'psych.loss_major', 'psych.loss_tension']
      .map((id) => ({ ...NativeSounds.config(id), enabled: false })), [])
  })
  const threshold = () => app.evaluate(async () =>
    (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().groupThreshold)
  await app.click('Ao Vivo', '.session-modes')
  await app.click('Dr. Armitage', '.sanity-list')
  assert.equal(await threshold(), 'stressed')
  // Entering the table with a worse group is a fall of 1.5 s
  await sleep(2500)
  const start = await listen(2)

  await app.fill('.loss-other input', 30)
  await app.click('Perder', '.loss-other')
  assert.equal(await threshold(), 'abyss')
  await sleep(3500)
  const lost = await listen(2)

  await app.evaluate(() => document.activeElement?.blur())
  for (const type of ['rawKeyDown', 'keyUp']) {
    await app.send('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 })
  }
  await waitFor(async () => (await threshold()) === 'stressed', 'the loss to be undone')
  await sleep(2500)
  const back = await listen(2)
  await app.evaluate(() => window.stopMusic())
  console.log(`  music: ${JSON.stringify({ start, lost, back })}`)
  assert.ok(lost < start * 0.1, `the abyss is not heard: ${lost} of ${start}`)
  assert.ok(back > start * 0.7, `the music is still down: ${back} of ${start}`)
  assert.deepEqual(app.problems, [])
})
