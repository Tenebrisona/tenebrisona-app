/** Looks for accessibility problems with axe-core in the main screens and states, in a small and in a common window. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { after, afterEach, before, beforeEach, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const SIZES = [[800, 600], [1280, 720]]
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
/**
 * A visible text that the accessible name does not have: who speaks to the computer cannot call it by what they read.
 * The output lists the ones there are, and they fail nothing yet, because each needs a choice of words.
 */
const ONLY_LISTED = 'label-content-name-mismatch'
const TITLE = 'A Casa Corbitt'

let dir, vite, app

/** What each test found. It goes through every state before it fails, so that one run tells everything. */
let found = []

/** Everything of WCAG 2.2 AA that axe can tell. What it is not sure about is not a problem. */
async function check(state) {
  for (const [width, height] of SIZES) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    // The contrast of something that is still fading in is not the one that stays
    await app.evaluate(() => Promise.race([
      Promise.allSettled(document.getAnimations().filter(({ effect }) => Number.isFinite(effect?.getComputedTiming().endTime)).map(({ finished }) => finished)),
      new Promise((resolve) => setTimeout(resolve, 1500))
    ]).then(() => null))
    found.push(...await app.evaluate(async (at) => {
      const { violations } = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] })
      return violations.flatMap(({ id, nodes }) => nodes.map(({ target, failureSummary }) => `${at} ${id}: ${target.join(' ')}\n    ${failureSummary.split('\n').slice(1).join(' ').trim()}`))
    }, `${state}, ${width}x${height}:`))
  }
}

const reload = async () => {
  await app.reload()
  // Through the protocol, the script does not depend on the policy of the page
  await app.send('Runtime.evaluate', { expression: AXE })
}
const openSession = async (mode, text) => {
  await reload()
  await app.click('Investigações')
  await app.click(`Abrir ${TITLE}`)
  await app.click(mode, '.session-modes')
  await app.waitForText(text)
}

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  app = await launchApp(join(dir, 'data'))
  const sounds = [['Violoncelo', 'music'], ['Chuva', 'ambience'], ['Porta', 'sfx'], ['Telefonista', 'voice']].map(([title, type]) => {
    const file = join(dir, `${type}.wav`)
    writeTone(file, { seconds: type === 'sfx' ? 1 : 20, sampleRate: 8000 })
    return { title, type, file_path: file.replaceAll('\\', '/') }
  })
  await app.evaluate(async (title, sounds) => {
    const ids = []
    for (const sound of sounds) ids.push((await window.api.importAsset(sound)).asset.id)
    const { id: investigation_id } = await window.api.createInvestigation({ title, type: 'oneshot', notes: 'Halloween.' })
    const temporary = { type: 'temporary', hours: 6 }
    for (const [character_name, sanity, phase] of [['Harvey', 58, { name: 'sane' }], ['Irene', 41, { name: 'bout', insanity: temporary, bout: { kind: 'flee', rounds: 4 } }], ['Walter', 47, { name: 'int_check' }]]) {
      await window.api.createInvestigator({ investigation_id, character_name, player_name: 'Ana', status: phase.insanity ? 'insane' : 'alive', mind: { sanity, mythos: 0, dayStart: 60, dayLoss: 60 - sanity, phase } })
    }
    const playlist = await window.api.createPlaylist({ investigation_id, name: 'Viagem', mode: 'loop' })
    await window.api.addPlaylistItem({ playlist_id: playlist.id, asset_id: ids[0], position: 0 })
    await window.api.createScene({ investigation_id, name: 'O porão', steps: [{ kind: 'effect', asset_id: ids[2], delay_ms: 60_000 }] })
  }, TITLE, sounds)
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

beforeEach(() => { found = [] })
afterEach((t) => {
  const listed = found.filter((problem) => problem.includes(ONLY_LISTED))
  for (const element of new Set(listed.map((problem) => problem.split('\n')[0].split(`${ONLY_LISTED}: `)[1]))) console.log(`${ONLY_LISTED} (${t.name}): ${element}`)
  const problems = found.filter((problem) => !listed.includes(problem))
  assert.equal(problems.length, 0, `\n${problems.join('\n')}`)
})

test('the home screen', async () => {
  await reload()
  await check('home')
})

test('the settings', async () => {
  await reload()
  await app.click('Configurações')
  for (const tab of ['Áudio & Voz', 'Mesa Conectada', 'Biblioteca & Atalhos', 'Sistema & Sobre']) {
    await app.click(tab, '.settings-tabs')
    await check(tab)
  }
})

test('a window over the investigations', async () => {
  await reload()
  await app.click('Investigações')
  await app.click('Nova investigação')
  await app.waitForText('Notas (opcional)')
  await check('new investigation')
})

test('the library, and the editor of a sound', async () => {
  await reload()
  await app.click('Liber Azathoth')
  await app.waitForText('Violoncelo')
  await check('library')
  await app.click('Editar Violoncelo')
  await app.waitForText('Usar o áudio inteiro')
  await check('editor')
})

test('Prep', async () => {
  await openSession('Preparo', 'Harvey')
  for (const tab of ['Dossiê', 'Investigadores', 'Sons', 'Playlists', 'Cenas', 'Tensão', 'Voz']) {
    await app.click(tab, '.prep-tabs, [role=tablist]')
    await check(`Prep, ${tab}`)
  }
})

test('Live: calm, with everything on, and with the panels open', async () => {
  await openSession('Ao Vivo', 'Harvey')
  await check('Live')
  await app.click('Abrir o microfone')
  await app.waitForText('Microfone aberto')
  await app.click('Viagem')
  await app.click('Vácuo')
  await app.waitForText('aperte para voltar')
  await check('Live, microphone and Vacuum')
  await app.click('Submix')
  await waitFor(() => app.evaluate(() => document.querySelector(':popover-open') !== null), 'the panel of the Submix')
  await check('Live, Submix')
  await app.press('Escape', 'Escape', 27)
  await app.press('j', 'KeyJ', 74)
  await check('Live, dossier')
})
