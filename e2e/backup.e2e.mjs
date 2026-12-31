/** What the Keeper gets back: from a backup, from the log of failures and from a download that hangs. */
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const TITLE = 'Máscaras'
let dir, data, preload, choices, vite, app

/** The app that opens again would be out of the hands of the test, which opens it instead. */
const MAIN = `
  const { app, clipboard, powerSaveBlocker } = require('electron')
  app.relaunch = () => console.log('relaunched')
  clipboard.writeText = (text) => console.log('copied: ' + JSON.stringify(text))
  const start = powerSaveBlocker.start.bind(powerSaveBlocker)
  powerSaveBlocker.start = (kind) => (console.log('awake: ' + kind), start(kind))
  const stop = powerSaveBlocker.stop.bind(powerSaveBlocker)
  powerSaveBlocker.stop = (id) => (console.log('asleep'), stop(id))
`
const said = () => app.output.join('')
const open = async () => (app = await launchApp(data, { preload, openFrom: choices }))
const titles = () => app.evaluate(async () => (await window.api.getInvestigations()).map(({ title }) => title))
const openSystem = async () => {
  await waitFor(() => app.evaluate(() => document.querySelector('.app-console:not([inert])') !== null), 'the opening to end', 30_000)
  await app.click('Configurações', '.app-console')
  await app.click('Sistema & Sobre', '.settings-tabs')
  await app.waitForText('Cópias de segurança')
}
const shot = async (name) => {
  if (!process.env.E2E_SHOTS) return
  await app.evaluate(() => document.querySelector('#settings-backup').scrollIntoView())
  await app.screenshot(join(process.env.E2E_SHOTS, name))
}
/** Confirms in the window, and opens the app again as the system would. */
const restore = async () => {
  // The page can be gone before it answers that it was clicked
  await app.evaluate(() => {
    const button = [...document.querySelectorAll('dialog[open] button')].find(({ textContent }) => textContent === 'Restaurar e reabrir')
    if (!button) throw new Error('there is nothing to confirm')
    setTimeout(() => button.click(), 100)
  })
  await waitFor(async () => said().includes('relaunched'), 'the app to close and open again', 20_000)
  await app.kill()
  await open()
}

before(async () => {
  dir = createDataDir()
  data = join(dir, 'data')
  preload = join(dir, 'main.cjs')
  choices = join(dir, 'choices.json')
  writeFileSync(preload, MAIN)
  // In the place of the yt-dlp of the computer, one that never ends
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'yt-dlp'), '#!/bin/sh\nexec sleep 600\n')
  chmodSync(join(bin, 'yt-dlp'), 0o755)
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`
  vite = await startVite()
  await open()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('an investigation that was deleted comes back from the copy made before', async () => {
  await app.evaluate(async (title) => {
    const { id } = await window.api.createInvestigation({ title, type: 'campaign', notes: '' })
    await window.api.deleteInvestigation(id)
    await window.api.createInvestigation({ title: 'Outra', type: 'oneshot', notes: '' })
  }, TITLE)
  await openSystem()
  await app.waitForText('antes de excluir uma investigação')
  await shot('backup-1280.png')
  await app.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
  await shot('backup-800.png')
  assert.equal(await app.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await app.click('antes de excluir uma investigação', '.settings-backups')
  await app.waitForText('Restaurar esta cópia?')
  if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, 'backup-confirm.png'))
  await restore()
  assert.deepEqual(await titles(), [TITLE])
  const [safety] = await app.evaluate(async () => (await window.api.getBackupStatus()).copies.filter(({ reason }) => reason === 'restore'))
  assert.ok(safety, 'there is a way back')
})

test('the copies also go to another folder, and what changed goes when the app closes', async () => {
  const disk = join(dir, 'disk')
  mkdirSync(disk)
  writeFileSync(choices, JSON.stringify([disk]))
  await openSystem()
  await app.click('Escolher pasta…', '.settings-mirror')
  await app.waitForText('As cópias também vão para:')
  await shot('backup-mirror.png')
  await app.click('Fazer cópia agora')
  await app.waitForText('Cópia feita.')
  await app.evaluate(() => window.api.createInvestigation({ title: 'A última', type: 'oneshot', notes: '' }))
  await app.close()
  const mirror = join(disk, readdirSync(disk)[0])
  assert.deepEqual(readdirSync(mirror).sort(), readdirSync(join(data, 'backups')).sort())

  // The disk of the app is lost, and the other one has everything
  writeFileSync(join(data, 'tenebrisona.db'), 'broken '.repeat(1000))
  const newest = readdirSync(mirror).filter((name) => name.endsWith('_daily.db')).sort().at(-1)
  writeFileSync(choices, JSON.stringify([preload, join(mirror, newest)]))
  await open()
  await app.waitForText('Não foi possível abrir o banco de dados')
  await openSystem()
  await app.click('Restaurar de um arquivo…')
  await app.click('Restaurar e reabrir', 'dialog[open]')
  await app.waitForText('Este arquivo não é uma cópia do Tenebrisona')
  // With the database broken, closing cannot save, and the Keeper is asked
  await restore()
  assert.deepEqual((await titles()).sort(), ['A última', TITLE].sort())
  assert.ok(readdirSync(data).some((name) => name.includes('damaged')), 'the broken one is still there')
})

test('a copy that does not reach the other folder is told in the tab, until one does', async () => {
  const disk = join(dir, 'disk')
  const warning = () => app.evaluate(() => [...document.querySelectorAll('.settings-tabs [role=tab]')].map((node) => node.querySelector('svg') !== null).join())
  // As a disk that was taken out
  renameSync(disk, `${disk}-away`)
  writeFileSync(disk, '')
  assert.equal(await app.evaluate(async () => (await window.api.createBackup()).hasMirrorFailed), true)
  await waitFor(() => app.evaluate(() => document.querySelector('.app-console:not([inert])') !== null), 'the opening to end', 30_000)
  await app.click('Configurações', '.app-console')
  await waitFor(async () => (await warning()) === 'false,false,false,true', 'the warning, with the first tab open')
  if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, 'backup-warning.png'))
  await app.click('Sistema & Sobre', '.settings-tabs')
  await app.waitForText('Cópias de segurança')
  rmSync(disk)
  renameSync(`${disk}-away`, disk)
  await app.click('Fazer cópia agora')
  await waitFor(async () => (await warning()) === 'false,false,false,false', 'the warning to go away')
  await app.click('Menu principal')
})

test('a failure of the page and of the app stay in the log, and go to the clipboard', async () => {
  await app.evaluate(() => console.error('the page failed'))
  const log = join(data, 'logs', 'tenebrisona.log')
  await waitFor(async () => existsSync(log) && readFileSync(log, 'utf8').includes('[page] the page failed'), 'the log')
  assert.match(readFileSync(log, 'utf8'), /\[main\] Could not/)
  await openSystem()
  await app.click('Copiar diagnóstico')
  await app.waitForText('Diagnóstico copiado.')
  const copied = JSON.parse(/copied: (".*")/.exec(said())[1])
  assert.match(copied, /^Tenebrisona \d/)
  assert.match(copied, /Database: open/)
  assert.match(copied, /the page failed/)
})

test('the screen stays on from the start of Ao Vivo to its end', async () => {
  assert.doesNotMatch(said(), /awake/)
  await app.reload()
  await app.click('Investigações')
  await app.click(`Abrir ${TITLE}`)
  await app.click('Ao Vivo', '.session-modes')
  await waitFor(async () => said().includes('awake: prevent-display-sleep'), 'the screen to be held')
  assert.doesNotMatch(said(), /asleep/)
  await app.click('Preparo', '.session-modes')
  await waitFor(async () => said().includes('asleep'), 'the screen to be let go')
})

test('a download that hangs can be cancelled', { skip: process.platform === 'win32' && 'the false yt-dlp is a script of sh' }, async () => {
  await app.reload()
  await app.click('Liber Azathoth', '.app-console')
  await waitFor(() => app.evaluate(() => {
    const drawer = document.querySelector('.import-link')
    if (drawer) drawer.open = true
    return drawer !== null
  }), 'the drawer of the link')
  await app.fill('.import-link input', 'https://example.com/som')
  await app.click('Baixar', '.import-link')
  await app.waitForText('Baixando…')
  await app.click('Cancelar o download', '.import-link')
  await waitFor(() => app.evaluate(() => !document.querySelector('.import-link').textContent.includes('Baixando')), 'the download to stop')
  assert.equal(await app.evaluate(() => document.activeElement.type), 'url')
  assert.equal(await app.evaluate(() => document.querySelector('.import-link [role=alert]')), null)
})
