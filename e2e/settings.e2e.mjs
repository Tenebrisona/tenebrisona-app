/** The tabs of Configurações: what is in each one, the keyboard, the warnings and the small window. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const TABS = {
  'Áudio & Voz': ['Som', 'Música e voz', 'Dispositivos de áudio'],
  'Mesa Conectada': ['Transmissão direta no Discord', 'Integração VTT', 'Fones da Mesa (LAN)'],
  'Biblioteca & Atalhos': ['Biblioteca', 'Fotos para capas', 'Atalhos fora do app', 'Atalhos do teclado'],
  'Sistema & Sobre': ['Idioma', 'Animações', 'Atualizações', 'Diagnóstico', 'Cópias de segurança', 'Créditos e licenças']
}
let dir, vite, app

const openTab = () => app.evaluate(() => document.querySelector('.settings-tabs [aria-selected="true"]').textContent)
const sections = () => app.evaluate(() => [...document.querySelectorAll('#settings-tabpanel :is(h3, legend:not(.visually-hidden))')].map((node) => node.textContent))
const setSize = (width, height) => app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  await app.click('Configurações')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('it opens in the sound, and each tab has only its own sections', async () => {
  assert.equal(await openTab(), 'Áudio & Voz')
  for (const [tab, expected] of Object.entries(TABS)) {
    await app.click(tab, '.settings-tabs')
    assert.deepEqual(await sections(), expected, tab)
  }
})

test('the arrows go around the tabs, with the focus', async () => {
  await app.click('Sistema & Sobre', '.settings-tabs')
  await app.press('ArrowRight', 'ArrowRight', 39)
  await waitFor(async () => (await openTab()) === 'Áudio & Voz', 'the first tab')
  assert.equal(await app.evaluate(() => document.activeElement.id), 'settings-tab-audio')
  await app.press('ArrowLeft', 'ArrowLeft', 37)
  await waitFor(async () => (await openTab()) === 'Sistema & Sobre', 'the last tab')
})

test('a problem in a tab that is closed shows in its name', async () => {
  const warned = () => app.evaluate(() => [...document.querySelectorAll('.settings-tabs button')].filter((node) => node.querySelector('.tab-warning')).map((node) => node.id))
  const setLost = (isTableLost) => app.evaluate(async (isTableLost) => {
    (await import('/src/audio/audio-devices.store.ts')).useAudioDevicesStore.setState({ isTableLost })
  }, isTableLost)
  assert.deepEqual(await warned(), [])
  await setLost(true)
  await waitFor(async () => (await warned()).join() === 'settings-tab-audio', 'the warning')
  await setLost(false)
  await waitFor(async () => (await warned()).length === 0, 'the warning to go away')
})

test('where the hallucinations start is saved', async () => {
  await app.click('Mesa Conectada', '.settings-tabs')
  await app.waitForText('Sala fechada')
  await waitFor(() => app.evaluate(() => document.querySelector('.settings-whispers select').value === 'private'), 'the choice to be read')
  await app.choose('.settings-whispers select', 'Fone e mesa')
  await waitFor(() => app.evaluate(async () => (await window.api.getSettings()).whisperDefaultRouting === 'both'), 'the choice to be saved')
  await app.click('Áudio & Voz', '.settings-tabs')
  await app.click('Mesa Conectada', '.settings-tabs')
  await waitFor(() => app.evaluate(() => document.querySelector('.settings-whispers select').value === 'both'), 'the saved choice')
})

test('the tabs fit in one line and nothing sticks out, in both languages', async () => {
  for (const language of ['English', 'Português (Brasil)']) {
    await app.evaluate(() => document.getElementById('settings-tab-system').click())
    await app.click(language, '#settings-tabpanel')
    for (const [width, height] of [[800, 600], [1280, 720], [1920, 1080]]) {
      await setSize(width, height)
      for (const id of ['audio', 'table', 'library', 'system']) {
        await app.evaluate((id) => document.getElementById(`settings-tab-${id}`).click(), id)
        await new Promise((resolve) => setTimeout(resolve, 150))
        const { lines, sticksOut } = await app.evaluate(() => {
          const panel = document.querySelector('.module-panel')
          const tabs = [...document.querySelectorAll('.settings-tabs button')]
          return {
            lines: new Set(tabs.map((node) => Math.round(node.getBoundingClientRect().top))).size,
            sticksOut: panel.scrollWidth > panel.clientWidth || tabs.some((node) => node.scrollWidth > node.clientWidth)
          }
        })
        await shot(`settings-${language.slice(0, 2)}-${width}-${id}`)
        assert.deepEqual({ lines, sticksOut }, { lines: 1, sticksOut: false }, `${language} ${width} ${id}`)
      }
    }
  }
  assert.deepEqual(app.problems, [])
})
