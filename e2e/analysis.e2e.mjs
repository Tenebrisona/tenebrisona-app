import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createDataDir, launchApp, removeDir, startVite, waitFor } from './driver.mjs'

const RATE = 48_000
const SECONDS = 24
/** i, iv, V, i in semitones from the tonic. */
const PROGRESSION = [[0, 3, 7], [5, 8, 12], [7, 11, 14], [0, 3, 7]]

/** Chords in a minor key, one per bar, with a click on every beat. `tonic` is in semitones from A3. */
function music(tonic, bpm) {
  const beat = 60 / bpm
  return Float32Array.from({ length: SECONDS * RATE }, (_, i) => {
    const t = i / RATE
    const bar = t % (beat * 4)
    const chord = PROGRESSION[Math.floor(t / (beat * 4)) % PROGRESSION.length]
    const fade = Math.min(1, bar / 0.02) * Math.exp(-bar)
    const notes = chord.reduce((sum, note) => sum + Math.sin(2 * Math.PI * 220 * 2 ** ((tonic + note) / 12) * t), 0)
    return 0.12 * notes * fade + 0.4 * Math.sin(2 * Math.PI * 60 * (t % beat)) * Math.exp(-(t % beat) / 0.05)
  })
}

const hiss = () => Float32Array.from({ length: SECONDS * RATE }, () => (Math.random() * 2 - 1) * 0.2)

/** A 16-bit mono WAV. */
function writeWav(path, samples) {
  const data = Buffer.alloc(44 + samples.length * 2)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + samples.length * 2, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(RATE, 24)
  data.writeUInt32LE(RATE * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((sample, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2))
  writeFileSync(path, data)
}

const FILES = { Marcha: music(0, 90), Valsa: music(7, 92), Distante: music(6, 90), Fuga: music(1, 172), Chuva: hiss() }

let dir, vite, app
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `${name}.png`))
const pathOf = (title) => join(dir, `${title}.wav`)
const saved = async (title) => (await app.evaluate(() => window.api.getAllAssets())).find((asset) => asset.title === title)
/** What the library says about the tempo and the key of a sound. */
const statusOf = (title) => app.evaluate((title) => {
  const row = [...document.querySelectorAll('.library-list > li')]
    .find((row) => row.querySelector('.library-title > span').textContent === title)
  const cells = [...(row?.querySelectorAll('.library-bpm, .library-key, .library-wide-cell > span') ?? [])]
  return cells.map((cell) => cell.textContent.trim()).filter(Boolean).join(', ')
}, title)
/** The titles on the list, from top to bottom. */
const listed = () => app.evaluate(() => [...document.querySelectorAll('.library-title > span:first-child')].map((node) => node.textContent))
const importFiles = async (titles) => {
  const { result } = await app.send('Runtime.evaluate', { expression: 'document.querySelector("input[type=file]")' })
  await app.send('DOM.setFileInputFiles', { objectId: result.objectId, files: titles.map(pathOf) })
}
const waitForStatus = (title, text) => waitFor(async () => (await statusOf(title)) === text, `"${title}" to say "${text}"`, 30_000)

before(async () => {
  dir = createDataDir()
  vite = await startVite()
  for (const [title, samples] of Object.entries(FILES)) writeWav(pathOf(title), samples)
  app = await launchApp(join(dir, 'data'))
  await app.evaluate(async () => {
    await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
  })
  await app.reload()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('importing finds the tempo and the key, and invents nothing for noise', async () => {
  const original = readFileSync(pathOf('Marcha'))
  await app.click('Liber Azathoth')
  await app.waitForText('Importar como')
  await importFiles(Object.keys(FILES))

  await waitForStatus('Chuva', 'Sem pulso nem tom claro')
  await waitFor(async () => (await statusOf('Distante'))?.includes('Mi bemol menor'), 'the slow music to be analysed', 30_000)
  await waitFor(async () => (await statusOf('Fuga'))?.includes('Si bemol menor'), 'the fast music to be analysed', 30_000)
  await shot('library-analysis')
  for (const [title, bpm, key] of [['Marcha', 90, 'Am'], ['Valsa', 92, 'Em'], ['Distante', 90, 'Ebm'], ['Fuga', 172, 'Bbm']]) {
    const asset = await saved(title)
    assert.ok(Math.abs(asset.bpm - bpm) <= 0.5, `${title}: ${asset.bpm} BPM`)
    assert.equal(asset.key, key)
  }
  const { bpm, key } = await saved('Chuva')
  assert.deepEqual({ bpm, key }, { bpm: null, key: null })
  assert.ok(readFileSync(pathOf('Marcha')).equals(original), 'the original file changed')
})

test('the Keeper corrects, clears and asks for the analysis again', async () => {
  await app.click('Editar Marcha')
  await app.fill('dialog [inputmode=decimal]', '400')
  await app.click('Salvar')
  await app.waitForText('BPM inválido')
  await app.fill('dialog [inputmode=decimal]', '45,5')
  await shot('library-harmony')
  await app.click('Salvar')
  await waitForStatus('Marcha', '45,5 BPM, Lá menor')
  assert.equal((await saved('Marcha')).bpm, 45.5)

  await app.click('Editar Marcha')
  await app.click('Limpar BPM e tom')
  await app.click('Salvar')
  await waitFor(async () => (await saved('Marcha')).key === null, 'the key to be cleared')
  assert.equal((await saved('Marcha')).bpm, null)

  await app.click('Analisar Marcha')
  await waitFor(async () => (await saved('Marcha')).key === 'Am', 'the new analysis', 30_000)
})

test('the library finds sounds, shows what fits with a music and says when a file repeats', async () => {
  assert.deepEqual(await listed(), ['Chuva', 'Distante', 'Fuga', 'Marcha', 'Valsa'])
  await app.fill('input[type=search]', 'VÁLSA')
  await waitFor(async () => (await listed()).join() === 'Valsa', 'the search')
  await app.press('Escape', 'Escape', 27)
  await waitFor(async () => (await listed()).length === 5, 'Esc to clear the search and stay in the library')
  await app.click('Efeito', '.segments')
  await app.waitForText('Nenhum som encontrado')
  await app.click('Limpar busca e filtros')

  await app.click('ver músicas que combinam com Marcha')
  await app.waitForText('Combinam com Marcha')
  assert.deepEqual(await listed(), ['Valsa'])
  await app.click('Voltar a todos os sons')
  await waitFor(async () => (await listed()).length === 5, 'every sound again')
  assert.equal(await app.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Editar Marcha')

  await app.click('ver músicas que combinam com Valsa')
  await app.waitForText('Combinam com Valsa')
  await app.press('Escape', 'Escape', 27)
  await waitFor(async () => (await listed()).length === 5, 'Esc to go one step back')

  await importFiles(['Valsa'])
  await app.waitForText('Já na biblioteca, nada mudou: Valsa')
  await app.click('Mostrar Valsa na lista')
  await waitFor(() => app.evaluate(() => document.activeElement.getAttribute('aria-label') === 'Editar Valsa'), 'the focus on the repeated sound')
  await app.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)))
  assert.equal(await app.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Editar Valsa')
  assert.equal((await listed()).length, 5)
})

test('the type changes only when saved, and leaving with changes asks first', async () => {
  const setType = (value) => app.evaluate((value) => {
    const select = document.querySelector('dialog select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
  await app.click('Editar Chuva')
  await setType('sfx')
  await app.waitForText('os passos que o usam deixam de tocar')
  await app.press('Escape', 'Escape', 27)
  await app.waitForText('Descartar as alterações?')
  await app.click('Continuar editando')
  await app.click('Cancelar')
  await app.click('Descartar')
  assert.equal((await saved('Chuva')).type, 'music')

  await app.click('Editar Chuva')
  await setType('ambience')
  await app.click('Salvar')
  await waitFor(async () => (await saved('Chuva')).type === 'ambience', 'the new type')
  await waitFor(() => app.evaluate(() => !document.querySelector('dialog[open]')), 'the editor to close')
})

test('Preparo suggests the music that fits with the one playing, and Ao Vivo does not', async () => {
  const suggestion = () => app.evaluate(() => document.querySelector('.mythos-compatible')?.textContent ?? null)
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Tensão', '.session-tabs')
  assert.equal(await suggestion(), null)
  await app.click('Sons', '.session-tabs')
  await app.click('Marcha', '.soundboard-loops')
  await app.click('Tensão', '.session-tabs')
  const text = await waitFor(suggestion, 'the suggestion')
  assert.ok(text.startsWith('Combinam com Marcha (') && text.endsWith('): Valsa.'), text)
  await shot('prep-compatible')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Vácuo')
  assert.equal(await suggestion(), null)
  assert.deepEqual(app.problems, [])
})
