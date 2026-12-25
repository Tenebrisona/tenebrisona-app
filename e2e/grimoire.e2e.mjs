/**
 * The Grimoire v2 in the real app: the import that tells the types apart, the search in two languages, the card of
 * a sound, collections, the changes to many sounds at once, the previews and the packs. No original file is touched.
 * Each test goes on from the one before.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

let dir, vite, app
const path = (...parts) => join(dir, ...parts)
const run = (fn, ...args) => app.evaluate(fn, ...args)

const SOUNDS = [
  ['Tiro de revolver.wav', { seconds: 1, frequency: 300, amplitude: 0.9 }],
  ['Porta rangendo.wav', { seconds: 2, frequency: 240 }],
  ['Dialogo do mordomo.wav', { seconds: 3, frequency: 180 }],
  ['Chuva ambiente loop.wav', { seconds: 30, frequency: 130, amplitude: 0.2 }],
  ['Valsa triste piano.wav', { seconds: 40, frequency: 220 }]
]
const file = (name) => path('sons', name)
const digest = (name) => createHash('sha256').update(readFileSync(file(name))).digest('hex')
const originals = new Map()

const titles = () => run(() => [...document.querySelectorAll('.library-list .library-title > span:first-child')].map((node) => node.textContent))
const waitForTitles = async (expected) => {
  let last
  await waitFor(async () => JSON.stringify(last = await titles()) === JSON.stringify(expected), `the list ${expected.join(', ')}`)
    .catch((cause) => { throw new Error(`The list has ${last.join(', ')}, and not ${expected.join(', ')}`, { cause }) })
}
const assets = () => run(() => window.api.getAllAssets())
const byTitle = async (title) => (await assets()).find((asset) => asset.title === title)
const search = (text) => app.fill('.library-search input', text)
/** Chooses an option by the texts of the list and of the option, as they are read on the screen. */
const choose = (label, option) => waitFor(() => run((label, option) => {
  const scope = document.querySelector('dialog[open]') ?? document
  const nameOf = (node) => node.getAttribute('aria-label') ?? [...node.labels ?? []].map(({ childNodes }) => childNodes[0].textContent).join('')
  const select = [...scope.querySelectorAll('select')].find((node) => nameOf(node).trim() === label)
  const chosen = [...select?.options ?? []].find(({ text }) => text === option)
  if (!chosen) return false
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, chosen.value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}, label, option), `"${option}" in "${label}"`)
const fieldOf = (label) => run((label) => {
  const scope = document.querySelector('dialog[open]') ?? document
  const node = [...scope.querySelectorAll('input, textarea')].find(({ labels }) => [...labels ?? []].some(({ textContent }) => textContent.trim() === label))
  if (!node) throw new Error(`No field "${label}"`)
  return node.id || (node.id = `field-${Math.random().toString(36).slice(2)}`)
}, label)
const type = async (label, value) => app.fill(`[id="${await fieldOf(label)}"]`, value)
const dialogCloses = () => waitFor(() => run(() => document.querySelector('dialog[open]') === null), 'the dialog to close')
const openEditor = async (title) => {
  await app.click(`Editar ${title}`)
  await app.waitForText('Ficha do Grimório')
  await waitFor(() => run(() => document.querySelector('.library-transport') !== null), 'the wave')
}
const openCard = async () => {
  await run(() => document.querySelector('.grimoire-card > summary').click())
  await waitFor(() => run(() => document.querySelector('.grimoire-card-body') !== null), 'the card')
}
const key = async (name, code, keyCode, modifiers) => {
  const event = { key: name, code, windowsVirtualKeyCode: keyCode, modifiers }
  await app.send('Input.dispatchKeyEvent', { ...event, type: 'rawKeyDown' })
  await app.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
}
const click = async (label, modifiers = 0) => {
  const point = await waitFor(() => run((label) => {
    const node = document.querySelector(`[aria-label="${label}"]`)
    node?.scrollIntoView({ block: 'center' })
    const box = node?.getBoundingClientRect()
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null
  }, label), `"${label}"`)
  for (const kind of ['mousePressed', 'mouseReleased']) await app.send('Input.dispatchMouseEvent', { ...point, type: kind, button: 'left', clickCount: 1, modifiers })
}
const SHIFT = 8
const CTRL = 2
const setSize = (width, height) => app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
const shot = async (name) => {
  for (const [width, height] of [[800, 600], [1280, 720]]) {
    await setSize(width, height)
    await new Promise((resolve) => setTimeout(resolve, 400))
    const wide = await run(() => {
      const scope = document.querySelector('dialog[open]') ?? document.querySelector('.module-frame')
      return [scope, ...scope.querySelectorAll('*')]
        .filter((node) => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(node).overflowX))
        .map((node) => `${node.tagName}.${node.className} +${node.scrollWidth - node.clientWidth}`)
    })
    assert.deepEqual(wide, [], `${name} scrolls to the side in ${width}x${height}`)
    if (process.env.E2E_SHOTS) await app.screenshot(join(process.env.E2E_SHOTS, `grimoire-${name}-${width}.png`))
  }
}

before(async () => {
  dir = createDataDir()
  for (const folder of ['sons', 'saida']) mkdirSync(path(folder))
  for (const [name, tone] of SOUNDS) {
    writeTone(file(name), { sampleRate: 16_000, ...tone })
    originals.set(name, digest(name))
  }
  vite = await startVite()
  app = await launchApp(path('data'), { openFrom: path('choices.json') })
  await app.click('Liber Azathoth')
  await app.waitForText('Importar como')
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('the automatic import tells effects, voices, ambiences and music apart, and says so', async () => {
  await choose('Importar como', 'Automático (detectar tipo)')
  await app.chooseFiles('.library-import input[type=file]', SOUNDS.map(([name]) => file(name)))
  await app.waitForText('5 sons importados.')
  const types = Object.fromEntries((await assets()).map((asset) => [asset.title, asset.type]))
  assert.deepEqual(types, {
    'Tiro de revolver': 'sfx', 'Porta rangendo': 'sfx', 'Dialogo do mordomo': 'voice', 'Chuva ambiente loop': 'ambience', 'Valsa triste piano': 'music'
  })
  assert.equal((await byTitle('Porta rangendo')).original_filename, 'Porta rangendo.wav')
  await shot('import')
})

test('the card is saved with the sound, renames it and leaves the file as it was', async () => {
  await openEditor('Porta rangendo')
  await app.waitForText('Arquivo importado: Porta rangendo.wav')
  await type('Título', 'Portão da cripta')
  await type('Notas do Guardião', 'Tocar quando abrirem o mausoléu')
  await app.click('Favorito')
  await openCard()
  await choose('Época', 'Anos 1920')
  await choose('Categoria rápida', 'Porta')
  await app.click('Média')
  await shot('card')
  await app.click('Salvar')
  await dialogCloses()
  const saved = await byTitle('Portão da cripta')
  assert.deepEqual(
    [saved.keeper_notes, saved.favorite, saved.era, saved.sfx_category, saved.intensity, saved.original_filename],
    ['Tocar quando abrirem o mausoléu', 1, '1920s', 'door', 2, 'Porta rangendo.wav']
  )
  assert.ok(existsSync(file('Porta rangendo.wav')))
  // An empty title is refused, and leaving asks before it throws the change away
  await openEditor('Portão da cripta')
  await type('Título', ' ')
  await app.click('Salvar')
  await app.waitForText('Dê um título ao som.')
  await app.click('Cancelar')
  await app.click('Descartar')
  await dialogCloses()
  assert.ok(await byTitle('Portão da cripta'))
})

test('the search reads both languages, the notes and the tempo, with the title first', async () => {
  const id = (await byTitle('Valsa triste piano')).id
  await run((id) => window.api.updateAsset(id, { bpm: 92, key: 'Dm', tags: ['Chuva'] }), id)
  await app.reload()
  await app.click('Liber Azathoth')
  await waitFor(async () => (await titles()).length === 5, 'the list')
  await key('f', 'KeyF', 70, CTRL)
  await waitFor(() => run(() => document.activeElement.matches('.library-search input')), 'the focus on the search')
  for (const [query, expected] of [
    ['gunshot', ['Tiro de revolver']],
    ['mausoleu', ['Portão da cripta']],
    ['chuva', ['Chuva ambiente loop', 'Valsa triste piano']],
    ['90-95', ['Valsa triste piano']],
    ['ré menor', ['Valsa triste piano']],
    ['nada disso', []]
  ]) {
    await search(query)
    await waitForTitles(expected)
  }
  await app.click('Limpar busca e filtros')
  await waitFor(async () => (await titles()).length === 5, 'every sound')
})

test('one preview plays at a time, and stops when the tab changes', async () => {
  const playing = () => run(() => [...document.querySelectorAll('.library-row-play.is-playing')].map((node) => node.getAttribute('aria-label')))
  const waitForPlaying = (expected) => waitFor(async () => JSON.stringify(await playing()) === JSON.stringify(expected), `"${expected}" playing`)
  await click('Ouvir Valsa triste piano')
  await waitForPlaying(['Parar Valsa triste piano'])
  await click('Ouvir Chuva ambiente loop')
  await waitForPlaying(['Parar Chuva ambiente loop'])
  await app.click('Efeitos Nativos')
  await waitFor(() => run(async () => (await import('/src/audio/AssetPreview.ts')).AssetPreview.position() === null), 'the silence')
  await app.click('Biblioteca')
  await waitFor(async () => (await titles()).length === 5, 'the list')
  assert.deepEqual(await playing(), [])
})

test('many sounds take tags, an era and a collection at once, and the filters add up', async () => {
  await app.click('Gerenciar coleções')
  await type('Nome da nova coleção', 'A Casa Corbitt')
  await app.click('Criar coleção')
  await waitFor(() => run(async () => (await window.api.getCollections()).length === 1), 'the collection')
  await shot('collections')
  await app.press('Escape', 'Escape', 27)
  await dialogCloses()

  await click('Selecionar Chuva ambiente loop')
  await click('Selecionar Portão da cripta', SHIFT)
  await app.waitForText('3 selecionados')
  await shot('selected')
  await app.click('Alterar', '.batch-bar')
  await choose('Época', 'Era vitoriana')
  await type('Adicionar tags', 'Casa, Noite')
  await choose('Pôr na coleção', 'A Casa Corbitt')
  await shot('batch')
  await app.click('Aplicar')
  await app.waitForText('3 sons alterados.')
  const names = ['Chuva ambiente loop', 'Dialogo do mordomo', 'Portão da cripta']
  const changed = (await assets()).filter(({ era }) => era === 'gaslight')
  assert.deepEqual(changed.map(({ title }) => title).sort(), names)
  assert.ok(changed.every(({ tags }) => tags.includes('Casa') && tags.includes('Noite')))

  // Esc takes the selection away, and not the page
  await run(() => document.querySelector('.library-row-select').focus())
  await app.press('Escape', 'Escape', 27)
  await waitFor(() => run(() => document.querySelector('.batch-bar') === null), 'the selection to go away')
  await choose('Coleção', 'A Casa Corbitt')
  await waitForTitles(names)
  await choose('Filtrar por tag', 'Casa')
  await choose('Filtrar por tag', 'Noite')
  await app.click('Filtros')
  await shot('filters')
  await run(() => [...document.querySelectorAll('.library-filter-panel label')].find(({ textContent }) => textContent === 'Favoritos').click())
  await waitForTitles(['Portão da cripta'])
  await app.click('Limpar tudo')
  await waitFor(async () => (await titles()).length === 5, 'every sound')
})

test('levelling lowers what is loud, leaves what is quiet, and touches no file', async () => {
  await click('Selecionar Tiro de revolver')
  await click('Selecionar Chuva ambiente loop')
  await app.click('Nivelar volume')
  await app.waitForText('2 sons nivelados.')
  const [loud, quiet] = [await byTitle('Tiro de revolver'), await byTitle('Chuva ambiente loop')]
  // Two equal channels with a sine of amplitude 0.9 are near -1 LUFS, and with 0.2 near -14
  assert.ok(loud.measured_lufs > -4 && loud.measured_lufs < 1, `${loud.measured_lufs} LUFS`)
  assert.ok(loud.volume < 0.2, `volume ${loud.volume}`)
  assert.ok(quiet.volume > loud.volume * 3, `volume ${quiet.volume}`)
  assert.ok(Math.abs((loud.measured_lufs + 20 * Math.log10(loud.volume)) - (quiet.measured_lufs + 20 * Math.log10(quiet.volume))) < 0.5)
  await click('Limpar seleção')
})

test('a loop keeps its introduction, and the end of it is where it starts again', async () => {
  await openEditor('Valsa triste piano')
  await type('Fim da introdução', '0:04')
  await app.press('Enter', 'Enter', 13)
  await app.waitForText('A primeira volta toca desde o início')
  await shot('intro')
  await app.click('Salvar')
  await dialogCloses()
  assert.equal((await byTitle('Valsa triste piano')).intro_end_ms, 4000)
})

test('an acoustic preset fills the controls of the sound, and is saved with it', async () => {
  await openEditor('Tiro de revolver')
  await run(() => document.querySelector('.sound-shaping > summary').click())
  await app.click('Atrás da Porta')
  await app.click('Salvar')
  await dialogCloses()
  const { filter_type, filter_hz } = await byTitle('Tiro de revolver')
  assert.equal(filter_type, 'lowpass')
  assert.ok(filter_hz < 2000)
})

test('the soundtrack of a session is heard in each threshold of the mind', async () => {
  await app.click('Efeitos Psicológicos')
  await choose('Música de fundo para teste', 'Valsa triste piano')
  for (const name of ['Abalado', 'Quebrado', 'Abismo']) {
    await app.click(name)
    await waitFor(() => run((name) => [...document.querySelectorAll('button[aria-pressed=true]')].some(({ textContent }) => textContent.includes(name)), name), `"${name}" on`)
  }
  await shot('thresholds')
  await app.click('Biblioteca')
  await waitFor(async () => (await titles()).length === 5, 'the list')
  // One context for everything, even after a preview
  assert.deepEqual(app.problems, [])
})

test('a pack takes the effects and the voices, and comes back with them', async () => {
  const { id } = await byTitle('Tiro de revolver')
  await run(async (id) => {
    await window.api.updateNativeSound('push.fail_impact', { mode: 'custom', custom_asset_id: id, volume: 0.4 })
    const { VOICE_PARAM_RANGES } = await import('/src/shared/voice-presets.ts')
    await window.api.createVoicePreset({
      name: 'Zelador', npc_role: 'Vigia do cemitério', campaign_hint: 'Arkham', acting_notes: 'Devagar, e nunca olha nos olhos.',
      ...Object.fromEntries(Object.entries(VOICE_PARAM_RANGES).map(([name, { neutral }]) => [name, neutral])), pitch_semitones: -3,
      quick_knobs: ['pitch_semitones', 'reverb_mix']
    })
  }, id)
  await app.reload()
  await app.click('Liber Azathoth')
  await app.click('Efeitos Nativos')
  await app.waitForText('Exportar pacote')
  writeFileSync(path('choices.json'), JSON.stringify([path('saida')]))
  await app.click('Exportar pacote')
  await app.waitForText('Pacote salvo em')
  await shot('exported')
  const [folder] = readdirSync(path('saida'))
  const manifest = JSON.parse(readFileSync(path('saida', folder, 'manifest.json'), 'utf8'))
  assert.equal(manifest.version, 2)
  assert.ok(manifest.slots.some(({ slot_id, volume }) => slot_id === 'push.fail_impact' && volume === 0.4))

  assert.equal(manifest.voices[0].acting_notes, 'Devagar, e nunca olha nos olhos.')

  await run(async () => {
    await window.api.resetNativeSounds('all')
    for (const { id } of await window.api.getVoicePresets()) await window.api.deleteVoicePreset(id)
  })
  writeFileSync(path('choices.json'), JSON.stringify([path('saida', folder, 'manifest.json')]))
  await app.click('Importar pacote')
  await app.waitForText('1 som entrou.')
  await shot('imported')
  const slot = (await run(() => window.api.getNativeSounds())).find(({ slot_id }) => slot_id === 'push.fail_impact')
  assert.equal(slot.volume, 0.4)
  assert.equal(slot.mode, 'custom')
  const [voice] = await run(() => window.api.getVoicePresets())
  assert.deepEqual([voice.name, voice.npc_role, voice.pitch_semitones], ['Zelador', 'Vigia do cemitério', -3])
  await app.press('Escape', 'Escape', 27)
  await dialogCloses()
})

test('many sounds are removed after a warning about where they are used, and the files stay', async () => {
  await app.click('Biblioteca')
  await waitFor(async () => (await titles()).length >= 5, 'the list')
  await click('Selecionar Dialogo do mordomo')
  await click('Selecionar Tiro de revolver')
  await app.click('Remover', '.batch-bar')
  await app.waitForText('Em uso: Tiro de revolver')
  await shot('remove')
  await app.click('Remover sons')
  await dialogCloses()
  await waitFor(async () => !(await titles()).some((title) => ['Dialogo do mordomo', 'Tiro de revolver'].includes(title)), 'the sounds to go away')
  for (const [name] of SOUNDS) assert.equal(digest(name), originals.get(name), `${name} changed`)
  assert.deepEqual(app.problems, [])
})

test('the page has no emoji and no symbol in the place of an icon, in the two languages', async () => {
  const symbols = () => run(() => /[\p{Extended_Pictographic}\u25A0-\u27BF]/u.exec(document.querySelector('.module-frame').innerText)?.[0] ?? null)
  for (const tab of ['Biblioteca', 'Efeitos Psicológicos', 'Efeitos Nativos', 'Criador de Vozes']) {
    await app.click(tab)
    await new Promise((resolve) => setTimeout(resolve, 300))
    assert.equal(await symbols(), null, tab)
    assert.equal(await run(() => document.querySelectorAll('.module-panel .plaque-button').length), 0, tab)
  }
  await app.click('Biblioteca')
  await run(async () => (await import('/src/shared/i18n/index.ts')).setLocale('en-US'))
  await app.waitForText('Import as')
  await shot('english')
  assert.equal(await symbols(), null)
})
