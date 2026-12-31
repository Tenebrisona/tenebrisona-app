/** What goes wrong in the middle of a session: a power cut, an error while drawing and a page that dies. */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const TITLE = 'A Queda'
let dir, vite, app

const open = () => launchApp(join(dir, 'data'))
const goLive = async () => {
  await app.reload()
  await app.click('Investigações')
  await app.click(`Abrir ${TITLE}`)
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(() => app.evaluate(() => document.querySelector('.session-live') !== null), 'Ao Vivo')
}
const savedEvents = () => app.evaluate(async () => (await window.api.getSessionLog(1)).map(({ event_type }) => event_type))
const loseSanity = () => app.evaluate(async () => {
  const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
  const { investigators, dispatchSanity } = useInvestigatorsStore.getState()
  dispatchSanity(investigators[0].id, { type: 'sanity_lost', amount: 1 })
})
const playing = () => app.evaluate(async () => [...(await import('/src/audio/AssetPlayer.ts')).AssetPlayer.getPlayingIds()].length)
/** An investigator without a mind is something that no screen can draw. The good one comes back for the next drawing. */
const breakScreen = () => app.evaluate(async () => {
  const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
  const { investigators } = useInvestigatorsStore.getState()
  try {
    useInvestigatorsStore.setState({ investigators: [{ ...investigators[0], mind: undefined }] })
  } catch {
    // React may throw to who changed the state
  }
  setTimeout(() => useInvestigatorsStore.setState({ investigators }), 100)
})

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  writeTone(join(dir, 'rain.wav'), { seconds: 3, amplitude: 0.1, sampleRate: 8000 })
  app = await open()
  await app.evaluate(async (path, title) => {
    await window.api.importAsset({ title: 'Chuva', type: 'ambience', file_path: path })
    const { id: investigation_id } = await window.api.createInvestigation({ title, type: 'campaign', notes: '' })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    await window.api.createInvestigator({ investigation_id, character_name: 'Walter Gilman', player_name: 'Ana', status: 'alive', mind })
  }, join(dir, 'rain.wav').replaceAll('\\', '/'), TITLE)
  await goLive()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('a power cut a few seconds after a loss keeps it in the timeline', async () => {
  await loseSanity()
  await sleep(3000)
  await app.kill()
  app = await open()
  assert.deepEqual(await savedEvents(), ['session_start', 'sanity_change'])
})

test('an error while drawing leaves the sound on, with a way to stop it and to go back', async () => {
  await goLive()
  await app.evaluate(async () => {
    const { AssetPlayer } = await import('/src/audio/AssetPlayer.ts')
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    await AssetPlayer.startLoop(useAudioStore.getState().assets[0])
  })
  for (const size of [[800, 600], [1280, 720]]) {
    await app.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false })
    await breakScreen()
    await app.waitForText('A tela do Tenebrisona falhou')
    assert.equal(await app.evaluate(() => document.activeElement.textContent), 'Voltar ao app')
    const details = await app.evaluate(() => {
      document.querySelector('.crash-screen details').open = true
      return document.querySelector('.crash-screen pre').textContent
    })
    assert.doesNotMatch(details, /[\\/](?:Users|home)[\\/](?!~)/i, 'the name of the user is on the screen')
    if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, `crash-${size[0]}.png`))
    assert.equal(await playing(), 1)
    await sleep(200)
    await app.click('Voltar ao app')
    await waitFor(() => app.evaluate(() => document.querySelector('.app-console:not([inert])') !== null), 'the main menu')
    assert.equal(await playing(), 1, 'going back stopped the sound')
    await app.click('Continuar')
    await waitFor(() => app.evaluate(() => document.querySelector('.session-live') !== null), 'the session, still in Ao Vivo')
  }
  await breakScreen()
  await app.waitForText('A tela do Tenebrisona falhou')
  // As small as a window with the screen enlarged: the title can still be reached
  await app.send('Emulation.setDeviceMetricsOverride', { width: 533, height: 400, deviceScaleFactor: 1, mobile: false })
  const top = await app.evaluate(() => {
    const screen = document.querySelector('.crash-screen')
    screen.querySelector('details').open = true
    screen.scrollTop = 0
    return screen.querySelector('h1').getBoundingClientRect().top
  })
  assert.ok(top >= 0, `the title is cut at ${top}`)
  await app.click('Parar tudo')
  await waitFor(async () => (await playing()) === 0, 'the silence')
})

test('the window still closes, and saves, with the error on the screen', async () => {
  await app.close()
  app = await open()
  assert.equal((await savedEvents()).at(-1), 'session_end')
})

test('a page that dies is opened again, after the app says what happened', async () => {
  await app.kill()
  // The page that comes back is another one for the DevTools, so the main process is what tells
  const preload = join(dir, 'reopen.cjs')
  writeFileSync(preload, `
    const { app, dialog } = require('electron')
    dialog.showMessageBox = async (_window, { message }) => (console.log('asked: ' + message), { response: 0 })
    app.on('web-contents-created', (_event, page) => page.on('did-finish-load', () => console.log('loaded, crashed: ' + page.isCrashed())))
  `)
  app = await launchApp(join(dir, 'data'), { preload })
  const said = () => app.output.join('')
  const loads = () => said().split('loaded, crashed: false').length - 1
  await waitFor(async () => loads() > 0, 'the first page')
  const before = loads()
  await app.send('Page.crash').catch(() => {})
  await waitFor(async () => said().includes('asked: O Tenebrisona parou de repente.') && loads() > before, 'the page to come back')
})
