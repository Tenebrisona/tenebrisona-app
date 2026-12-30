/**
 * One whole night of a Keeper, from an empty database to the app opened again the
 * next day. Everything is done and read on the screen: no call to `window.api` and
 * no store, so a control that does nothing fails here. Each test goes on from the
 * one before.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

const TITLE = 'A Casa Corbitt'
/** [title, type, seconds]. The music outlasts the test, so that its playlist plays it once. */
const SOUNDS = [['Violoncelo', 'Música', 240], ['Chuva', 'Ambiente', 3], ['Porta rangendo', 'Efeito', 1]]
/** What the timeline must tell, in this order. The bout and its rounds are drawn. */
const NIGHT = [
  /^Início do Ao Vivo$/,
  /^Cena: A porta$/,
  /^Mythos Meter no nível II$/,
  /^Playlist Noite: Violoncelo$/,
  /^Loop: Chuva$/,
  /^Efeito: Porta rangendo$/,
  /^Harvey Walters perdeu 5 de Sanidade \(60 → 55\)$/,
  /^Surto de Harvey Walters: .+ \(rodadas: \d+\)$/,
  /^Mythos Meter no nível III$/,
  /^Vácuo$/,
  /^Rolagem forçada$/,
  /^Rolagem forçada: sucesso$/,
  /^Fim do Ao Vivo$/
]

let dir, vite, app
/** What the timeline said before the app closed. */
let written
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `flow-${name}.png`))
const open = async () => {
  app = await launchApp(join(dir, 'data'), { saveTo: dir })
  // Until the opening ends, a click only hurries it
  await waitFor(() => app.evaluate(() => document.querySelector('.app-console:not([inert])') !== null), 'the opening to end', 30_000)
}

/** The text of everything that a selector finds, as it is read on the screen. */
const texts = (selector) => app.evaluate((selector) =>
  [...document.querySelectorAll(selector)].map((node) => (node.innerText || node.textContent).replace(/\s+/g, ' ').trim()), selector)
const waitForTexts = async (selector, expected, message) => {
  let last
  try {
    await waitFor(async () => {
      last = await texts(selector)
      return last.length === expected.length && expected.every((part, i) => last[i].includes(part))
    }, message)
  } catch (cause) {
    throw new Error(`${message}: ${JSON.stringify(last)}`, { cause })
  }
}
const isPressed = (name, within, expected = true) => waitFor(() => app.evaluate((name, within, expected) => {
  const button = [...document.querySelectorAll(`${within} button`)].find((node) => (node.getAttribute('aria-label') ?? node.textContent).includes(name))
  return button?.getAttribute('aria-pressed') === String(expected)
}, name, within, expected), `"${name}" to be ${expected ? 'on' : 'off'}`)
const isClosed = () => waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the dialog to close')

/** Gives the focus to a field by its label, and selects what it has. */
const focusField = (label) => waitFor(() => app.evaluate((label) => {
  const scope = document.querySelector('dialog[open]') ?? document
  const nameOf = (node) => (node.getAttribute('aria-label') ?? [...(node.labels?.[0]?.childNodes ?? [])]
    .filter((child) => child.nodeType === Node.TEXT_NODE).map(({ data }) => data).join('')).trim()
  const field = [...scope.querySelectorAll('input, select, textarea')].find((node) => nameOf(node) === label)
  if (!field || field.disabled) return false
  field.focus()
  if (field.type === 'text') field.select()
  return document.activeElement === field
}, label), `field "${label}"`)
const fill = async (label, value) => {
  await focusField(label)
  await app.send('Input.insertText', { text: value })
}
/** Goes down a select with the arrows, until the option. */
const choose = async (label, option) => {
  await focusField(label)
  const current = () => app.evaluate(() => document.activeElement.selectedOptions?.[0].text)
  await app.press('Home', 'Home', 36)
  for (let last; (await current()) !== option; ) {
    const now = await current()
    assert.notEqual(now, last, `"${label}" has no option "${option}"`)
    last = now
    await app.press('ArrowDown', 'ArrowDown', 40)
  }
}
const key = (type, letter) =>
  app.send('Input.dispatchKeyEvent', { type, key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0), ...(type === 'keyDown' && { text: letter }) })
const pressLetter = (letter) => app.press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0))
const tab = (name) => app.click(name, '.session-tabs')
const timeline = () => texts('.timeline-events tbody td:nth-child(3)')

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const [title, , seconds] of SOUNDS) writeTone(join(dir, `${title}.wav`), { seconds, amplitude: 0.2, sampleRate: 8000 })
  await open()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('imports three sounds, each of its type', async () => {
  await app.click('Liber Azathoth')
  await app.waitForText('Nenhum som ainda')
  for (const [title, type] of SOUNDS) {
    await choose('Importar como', type)
    await app.chooseFiles('.library-file input', [join(dir, `${title}.wav`)])
    await app.waitForText(`Importado como ${type}: ${title}`)
  }
  await waitForTexts('.library-title', ['Chuva', 'Porta rangendo', 'Violoncelo'], 'the three sounds')
  await waitForTexts('.library-facts > .badge', ['Ambiente', 'Efeito', 'Música'], 'the types')
})

test('cuts a sound and lowers its volume', async () => {
  await app.click('Editar Chuva')
  await app.waitForText('Arquivo: 0:03')
  await fill('Início', '0:00,500')
  await app.press('Enter', 'Enter', 13)
  await fill('Fim', '0:02,500')
  await app.press('Enter', 'Enter', 13)
  await shot('editor')
  await app.click('Salvar')
  await isClosed()
  await waitForTexts('.library-title', ['Chuva Corte: 0:00,5 a 0:02,5', 'Porta rangendo', 'Violoncelo'], 'the cut')

  await focusField('Volume de Chuva')
  for (let i = 0; i < 30; i++) await app.press('ArrowLeft', 'ArrowLeft', 37)
  await waitForTexts('.library-list output', ['70%', '100%', '100%'], 'the volume')
  await shot('library')
})

test('creates the investigation and its two investigators', async () => {
  await app.click('Investigações')
  await app.click('Nova investigação')
  await fill('Título', TITLE)
  await fill('Notas (opcional)', 'Boston, 1920.')
  await app.click('Criar investigação')
  await isClosed()
  // A new investigation may open by itself
  await waitFor(() => app.evaluate(() => document.querySelector('.inv-open, .session-tabs') !== null), 'the investigation')
  if ((await texts('.session-tabs')).length === 0) await app.click(`Abrir ${TITLE}`)
  for (const [character, player, sanity] of [['Harvey Walters', 'Ana', '60'], ['Joana Prado', 'Bia', '55']]) {
    await app.click('Novo investigador')
    await fill('Personagem', character)
    await fill('Jogador', player)
    await fill('Sanidade atual', sanity)
    await app.click('Cadastrar investigador')
    await isClosed()
  }
  await waitForTexts('.sheet', ['Harvey Walters', 'Joana Prado'], 'the sheets')
})

test('writes a playlist and a scene', async () => {
  await tab('Playlists')
  await app.click('Nova playlist')
  await fill('Nome', 'Noite')
  await app.click('Criar playlist')
  await isClosed()
  await app.click('Adicionar sons a Noite')
  await app.pickSound('Violoncelo')
  await app.click('Pronto')
  await waitForTexts('.deck-item-name', ['Violoncelo'], 'the track')

  await tab('Cenas')
  await app.click('Nova cena')
  await app.click('Cena Sequencial')
  await fill('Nome', 'A porta')
  await app.click('Som do passo 1')
  await app.pickSound('Porta rangendo')
  await app.click('Adicionar passo')
  await choose('Ação do passo 2', 'Nível do Mythos Meter')
  await choose('Nível do passo 2', 'II, Presságio')
  await fill('Espera do passo 2, em segundos', '0,5')
  await app.click('Criar cena')
  await isClosed()
  await waitForTexts('.deck-items li', ['Porta rangendo', 'Mythos Meter: II, Presságio após 0,5 s'], 'the steps')
})

test('plays the scene, the playlist, the loop and an effect', async () => {
  await app.click('Ao Vivo', '.session-modes')
  await app.click('A porta', '.scene-strip')
  await isPressed('Nível II:', '.mythos-levels')
  await app.click('Noite', '.playlist-strip')
  await app.waitForText('1 de 1: Violoncelo')
  await app.click('Chuva', '.soundboard-loops')
  await isPressed('Chuva', '.soundboard-loops')
  await app.press('1', 'Digit1', 49)
  await waitFor(() => app.evaluate(() => document.querySelector('.sfx-button.is-playing') !== null), 'the effect')
  // The timeline only has what was heard, and on a busy computer the files take a while to start
  await waitFor(() => app.evaluate(async () => {
    const { useSessionLogStore } = await import('/src/features/investigations/session-log.store.ts')
    const { useInvestigationStore } = await import('/src/features/investigations/investigation.store.ts')
    const saved = await window.api.getSessionLog(useInvestigationStore.getState().activeInvestigation.id)
    const text = JSON.stringify([...saved, ...useSessionLogStore.getState().pending])
    return ['Violoncelo', 'Chuva', 'Porta rangendo'].every((title) => text.includes(title))
  }), 'the sounds to be heard', 30_000)
  await shot('playing')
})

test('takes Harvey through a loss, the INT roll and a bout', async () => {
  await app.click('Harvey Walters', '.sanity-list')
  await app.click('Perder 5')
  await waitForTexts('.sanity-value', ['55', '55'], 'the loss')
  await waitForTexts('.sanity-phase', ['Teste de INT', 'Estável'], 'the INT roll')
  await app.click('INT passou')
  await waitForTexts('.sanity-phase', ['Surto agora', 'Estável'], 'the bout to be due')
  await app.click('Iniciar surto')
  await waitForTexts('.sanity-phase', ['Em surto', 'Estável'], 'the bout')
  await shot('bout')
  await app.click('Encerrar o surto')
  await waitForTexts('.sanity-phase', ['Insano', 'Estável'], 'the bout to end')
})

test('raises the tension, cuts everything and comes back', async () => {
  await pressLetter('e')
  await isPressed('Nível III:', '.mythos-levels')
  await pressLetter('v')
  await isPressed('Vácuo ativo', '.mythos-meter')
  await shot('vacuum')
  await pressLetter('v')
  await isPressed('Vácuo', '.mythos-meter', false)
  await isPressed('Nível III:', '.mythos-levels')
})

test('forces a roll with R held, and answers with S', async () => {
  await key('keyDown', 'r')
  await isPressed('Forçar a Rolagem', '.push-roll')
  await pressLetter('s')
  await isPressed('Forçar a Rolagem', '.push-roll', false)
  await key('keyUp', 'r')
})

test('opens and closes the microphone', async () => {
  await app.click('Abrir o microfone')
  await app.waitForText('Microfone aberto')
  await app.click('Microfone aberto', '.voice-panel')
  await app.waitForText('Abrir o microfone')
})

test('stops every sound with one click', async () => {
  await isPressed('Noite', '.playlist-strip')
  await app.click('Parar tudo')
  await isPressed('Noite', '.playlist-strip', false)
  await isPressed('Chuva', '.soundboard-loops', false)
  await waitFor(() => app.evaluate(() => !document.querySelector('.stop-all')), 'the button to go away')
})

test('reads the night in the timeline, and exports it', async () => {
  await app.click('Preparo', '.session-modes')
  await tab('Linha do tempo')
  await waitFor(async () => (await timeline()).at(-1) === 'Fim do Ao Vivo', 'the end of the night')
  written = await timeline()
  assert.equal(written.length, NIGHT.length, written.join(' | '))
  NIGHT.forEach((line, i) => assert.match(written[i], line))
  await shot('timeline')

  await app.click('Markdown', '.timeline-export')
  const file = join(dir, `Linha do tempo - ${TITLE}.md`)
  await app.waitForText(`Linha do tempo salva em ${file}`)
  const lines = readFileSync(file, 'utf8').split('\n')
  assert.equal(lines[0], `# ${TITLE}`)
  const times = await texts('.timeline-events time')
  assert.deepEqual(lines.filter((line) => line.startsWith('- ')), written.map((line, i) => `- **${times[i]}** ${line}`))
})

const FOLLOWS = '.investigators-bar select'
test('makes the sound follow who is worst', async () => {
  await tab('Investigadores')
  await app.evaluate((selector) => {
    const select = document.querySelector(selector)
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'worst')
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }, FOLLOWS)
  await app.waitForText('Pior 55')
  await waitFor(() => app.evaluate(async () => (await window.api.getSettings()).groupSanityMode === 'worst'), 'the choice to be saved')
})

test('finds everything there after closing and opening the app', async () => {
  assert.deepEqual(app.problems, [])
  await app.close()
  await open()

  await app.click('Liber Azathoth')
  await waitForTexts('.library-title', ['Chuva Corte: 0:00,5 a 0:02,5', 'Porta rangendo', 'Violoncelo'], 'the sounds')
  await waitForTexts('.library-facts > .badge', ['Ambiente', 'Efeito', 'Música'], 'the types')
  await waitForTexts('.library-list output', ['70%', '100%', '100%'], 'the volumes')

  await app.click('Investigações')
  await waitForTexts('.inv-row', [TITLE], 'the investigation')
  await waitForTexts('.inv-notes', ['Boston, 1920.'], 'the notes')
  await app.click(`Abrir ${TITLE}`)
  await waitForTexts('.sheet-sanity', ['55 de 99', '55 de 99'], 'the Sanity')
  await waitForTexts('.sheet h3', ['Harvey Walters', 'Joana Prado'], 'the names')
  assert.equal(await app.evaluate((selector) => document.querySelector(selector).value, FOLLOWS), 'worst')
  await app.waitForText('Pior 55')
  await waitForTexts('.sheet-mind p', ['Insanidade temporária', 'Mente estável'], 'the minds')
  await tab('Playlists')
  await waitForTexts('.deck h3', ['Noite'], 'the playlist')
  await waitForTexts('.deck-item-name', ['Violoncelo'], 'the track')
  await tab('Cenas')
  await waitForTexts('.deck h3', ['A porta'], 'the scene')
  await waitForTexts('.deck-items li', ['Porta rangendo', 'Mythos Meter: II, Presságio após 0,5 s'], 'the steps')
  await tab('Linha do tempo')
  await waitForTexts('.timeline-events tbody td:nth-child(3)', written, 'the same night')
  await shot('reopened')
  assert.deepEqual(app.problems, [])
})
