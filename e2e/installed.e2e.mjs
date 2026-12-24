import assert from 'node:assert/strict'
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'vite'
import { createDataDir, launchApp, removeDir, waitFor, writeTone } from './driver.mjs'

/** The built page, opened from the disk as in the installed app: no Vite, and with the rules of a page that loads nothing from outside. */
let dir, app, menuFile
before(async () => {
  dir = createDataDir()
  menuFile = join(dir, 'menu.txt')
  const preload = join(dir, 'menu.cjs')
  writeFileSync(preload, `
    const { app, Menu } = require('electron')
    app.on('browser-window-created', (_event, window) => window.once('show', () =>
      require('node:fs').writeFileSync(${JSON.stringify(menuFile)}, Menu.getApplicationMenu() ? 'menu' : 'none')))
  `)
  // The parallel runner builds it before the suites, so as not to take the processor from them
  if (process.env.TENEBRISONA_BUILT !== '1') await build({ logLevel: 'error' })
  writeTone(join(dir, 'Chuva.wav'), { seconds: 12 })
  copyFileSync(join(import.meta.dirname, '..', 'icon.png'), join(dir, 'cover.png'))
  app = await launchApp(join(dir, 'data'), { isInstalled: true, preload })
})
after(async () => {
  await app?.kill()
  await removeDir(dir)
})

test('a sound is imported, analysed, drawn and heard', async () => {
  await app.evaluate(() => window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' }))
  await app.reload()
  await app.click('Liber Azathoth')
  await app.waitForText('Importar como')
  const { result } = await app.send('Runtime.evaluate', { expression: 'document.querySelector("input[type=file]")' })
  await app.send('DOM.setFileInputFiles', { objectId: result.objectId, files: [join(dir, 'Chuva.wav')] })
  // The analysis runs in a worker of its own
  await waitFor(() => app.evaluate(() => /Sem pulso|BPM,/.test(document.querySelector('.library-title')?.parentElement.textContent)), 'the analysis', 30_000)
  // The rules of the page let the image of the sound in
  await waitFor(() => app.evaluate(() => document.querySelector('.sound-cover img')?.naturalWidth > 0), 'the cover')
  await app.click('Editar Chuva')
  await waitFor(() => app.evaluate(() => {
    const text = document.querySelector('dialog[open]').textContent
    return /Arquivo: /.test(text) && !text.includes('Desenhando a onda')
  }), 'the wave', 30_000)
  await app.click('Cancelar')

  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await app.click('Chuva', '.soundboard-loops')
  await waitFor(() => app.evaluate(() => document.querySelector('.stop-all') !== null), 'the loop to play')
  // A file that cannot be played stops by itself
  await new Promise((resolve) => setTimeout(resolve, 1500))
  assert.ok(await app.evaluate(() => document.querySelector('.stop-all') !== null))
  await app.click('Parar tudo')
  assert.deepEqual(app.problems, [])
})

test('the page cannot run a script that is not its own, nor talk to other places', async () => {
  const result = await app.evaluate(async () => {
    const blocked = []
    document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) => blocked.push(effectiveDirective))
    const script = document.createElement('script')
    script.textContent = 'window.wasInjected = true'
    document.body.append(script)
    const reached = await fetch('http://127.0.0.1:9/').then(() => true, () => false)
    await new Promise((resolve) => setTimeout(resolve, 200))
    return { wasInjected: window.wasInjected === true, reached, blocked: blocked.sort() }
  })
  assert.deepEqual(result, { wasInjected: false, reached: false, blocked: ['connect-src', 'script-src-elem'] })
})

test('it opens no window, goes nowhere, and uses no device but the microphone', async () => {
  const before = await app.evaluate(() => location.href)
  const result = await app.evaluate(async () => {
    const window2 = window.open('https://example.com')
    const ask = (constraints) => navigator.mediaDevices.getUserMedia(constraints).then((stream) => {
      stream.getTracks().forEach((track) => track.stop())
      return 'allowed'
    }, (error) => error.name)
    return {
      opened: window2 !== null,
      microphone: await ask({ audio: true }),
      camera: await ask({ video: true }),
      place: await new Promise((resolve) => navigator.geolocation.getCurrentPosition(() => resolve('allowed'), ({ code }) => resolve(code)))
    }
  })
  assert.deepEqual(result, { opened: false, microphone: 'allowed', camera: 'NotAllowedError', place: 1 })
  await app.evaluate(() => { location.href = 'https://example.com' })
  await new Promise((resolve) => setTimeout(resolve, 500))
  assert.equal(await app.evaluate(() => location.href), before)
})

test('there is no menu, whose reload would lose what is not saved yet', async () => {
  await waitFor(async () => existsSync(menuFile), 'the window to be shown')
  assert.equal(readFileSync(menuFile, 'utf8'), 'none')
})
