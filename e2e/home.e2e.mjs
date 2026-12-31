/** The home screen: its corners, the seals of the console, the language and the way out. */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'

/** The last three are the edges between one layout and the next. */
const SIZES = [[800, 600], [1280, 720], [1920, 1080], [961, 640], [1216, 700], [1856, 1000]]
const ESCAPE = ['Escape', 'Escape', 27]
const M = ['m', 'KeyM', 77]
const LONG = 'A Sombra sobre Innsmouth: o que o mar devolveu à família Marsh depois do inverno'

let dir, vite, app, data
const shot = (name) => process.env.E2E_SHOTS && app.screenshot(join(process.env.E2E_SHOTS, `home-${name}.png`))
const settings = () => app.evaluate(() => window.api.getSettings())
const textOf = (selector) => app.evaluate((selector) => document.querySelector(selector)?.textContent.trim() ?? null, selector)
const hasText = (selector, text) => waitFor(async () => (await textOf(selector))?.includes(text), `"${text}" in ${selector}`)
const isGone = (selector) => waitFor(() => app.evaluate((selector) => !document.querySelector(selector), selector), `${selector} to go away`)
const isFocused = (id) => waitFor(() => app.evaluate((id) => document.activeElement.id === id, id), `the focus on ${id}`)
const heading = (text) => hasText('.module-panel h2', text)
const create = (title) => app.evaluate(async (title) => (await window.api.createInvestigation({ title, type: 'campaign', notes: '' })).id, title)
/** Clicks by id: the names change with the language. */
const clickOn = async (id) => {
  const point = await waitFor(() => app.evaluate((id) => {
    const node = document.getElementById(id)
    if (!node || node.closest('[inert]')) return null
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  }, id), `#${id}`)
  await app.clickAt(point)
}
const toMenu = async () => {
  await app.click('Menu principal')
  await isGone('.module-frame')
}

before(async () => {
  dir = createDataDir()
  data = join(dir, 'data')
  vite = await startVite()
  app = await launchApp(data)
  await app.evaluate(() => window.api.updateSettings({ motion: 'full' }))
  await app.reload()
})
after(async () => {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

/** Runs in the page before the app: keeps what is in sight as soon as the home screen is there. */
function watchFirstPaint() {
  window.firstPaint = null
  const read = () => {
    const parts = ['.console-body', '.home-corner', '.title-logo'].map((selector) => [selector, document.querySelector(selector)])
    if (parts.some(([, node]) => !node)) return
    window.firstPaint = Object.fromEntries(parts.map(([selector, node]) => [selector, getComputedStyle(node).opacity]))
  }
  // It answers after the layout effects and before the paint: what it reads is what the first paint shows
  new MutationObserver((_, observer) => {
    read()
    if (window.firstPaint) observer.disconnect()
  }).observe(document, { childList: true, subtree: true })
}

for (const isQuick of [false, true]) {
  test(`the ${isQuick ? 'quick' : 'whole'} opening starts with nothing in sight`, async () => {
    const { identifier } = await app.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${watchFirstPaint})()` })
    await app.evaluate((isQuick) => {
      if (isQuick) sessionStorage.setItem('intro-seen', '1')
      else sessionStorage.removeItem('intro-seen')
      window.isOldPage = true
    }, isQuick)
    await app.send('Page.reload')
    const first = await waitFor(() => app.evaluate(() => !window.isOldPage && window.firstPaint), 'the first frame', 45_000)
    await app.send('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    assert.deepEqual(first, { '.console-body': '0', '.home-corner': '0', '.title-logo': '0' })
    await app.evaluate(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })))
    // And everything is there when it ends, with nothing of it left on the stage
    await waitFor(() => app.evaluate(() => !document.querySelector('.app-console').inert), 'the opening to end', 45_000)
    assert.deepEqual(await app.evaluate(() => ['.console-body', '.home-corner', '.title-logo'].map((selector) => getComputedStyle(document.querySelector(selector)).opacity)), ['1', '1', '1'])
    assert.equal(await app.evaluate(() => document.querySelector('.app-stage').style.length), 0)
  })
}

test('with nothing to continue, the corner is empty, and Esc gives the focus back to the seal', async () => {
  await waitFor(() => app.evaluate(() => document.getElementById('home-version') !== null), 'the corners')
  assert.equal(await textOf('#home-continue'), null)
  await shot('empty')
  await clickOn('console-investigations')
  await heading('Investigações')
  assert.equal(await textOf('.home-corner'), null, 'no corner over a module')
  assert.equal(await app.evaluate(() => document.getElementById('console-quit').inert), true, 'no way out by accident inside a module')
  await app.press(...ESCAPE)
  await isFocused('console-investigations')
})

test('"Continuar" opens the last investigation, the newest before any, and never an archived one', async () => {
  const first = await create(LONG)
  const second = await create('A Casa Corbitt')
  await app.reload()
  await hasText('#home-continue', 'A Casa Corbitt')

  // Opened from the list, it becomes the one to continue
  await app.click('Investigações', '.app-console')
  await app.click(`Abrir ${LONG}`)
  await app.waitForText('Linha do tempo')
  await waitFor(async () => (await settings()).lastInvestigationId === first, 'the last one to be saved')
  await toMenu()
  await hasText('#home-continue', LONG)
  await app.reload()
  await hasText('#home-continue', LONG)
  await clickOn('home-continue')
  await app.waitForText('Linha do tempo')
  await app.press(...ESCAPE)
  await sleep(300)
  await app.waitForText('Linha do tempo') // Esc never ends an open investigation
  await toMenu()
  await isFocused('home-continue')
  // The tip is for the keyboard
  await app.press('Tab', 'Tab', 9)
  await app.evaluate(() => document.getElementById('home-continue').focus())
  await waitFor(() => app.evaluate(() => document.querySelector('.truncation-tip')?.textContent.includes('inverno') &&
    document.querySelector('.truncation-tip').getBoundingClientRect().bottom < innerHeight), 'the whole title, inside the window')

  await app.evaluate((id) => window.api.setInvestigationArchived(id, true), first)
  await app.reload()
  await hasText('#home-continue', 'A Casa Corbitt')
  await app.evaluate((id) => window.api.deleteInvestigation(id), second)
  await app.reload()
  await waitFor(() => app.evaluate(() => document.getElementById('home-version') !== null), 'the corners')
  await sleep(300)
  assert.equal(await textOf('#home-continue'), null)
  await app.evaluate((id) => window.api.setInvestigationArchived(id, false), first)
  await app.reload()
  await hasText('#home-continue', LONG)
})

test('with an investigator not saved yet, "Continuar" explains and opens nothing', async () => {
  const expected = app.problems.length
  const rename = (name) => app.evaluate(async (name) => {
    const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
    const [{ id }] = await window.api.getInvestigations()
    const mind = { sanity: 50, mythos: 0, dayStart: 50, dayLoss: 0, phase: { name: 'sane' } }
    const { investigators, setInvestigators } = useInvestigatorsStore.getState()
    if (investigators.length === 0) {
      setInvestigators([await window.api.createInvestigator({ investigation_id: id, player_name: 'Ana', character_name: 'Harvey', status: 'alive', mind })])
    }
    const { investigators: [person], editInvestigator } = useInvestigatorsStore.getState()
    editInvestigator(person.id, { player_name: 'Ana', character_name: name, isDead: false, events: [] })
  }, name)
  await rename(42) // the main process refuses it
  await clickOn('home-continue')
  await hasText('.home-notice', 'ainda não foi salva')
  await shot('pending')
  assert.equal(await textOf('.module-frame'), null)
  await rename('Harvey Walters')
  await clickOn('home-continue')
  await app.waitForText('Linha do tempo')
  await toMenu()
  assert.equal(await textOf('.home-notice'), null)
  assert.ok(app.problems.splice(expected).every((text) => text.includes('[Investigators]')))
})

test('the seal of the Liber is only there with a real problem', async () => {
  const path = join(dir, 'Chuva.wav')
  writeTone(path, { seconds: 1 })
  await app.evaluate((path) => window.api.importAsset({ title: 'Chuva', type: 'ambience', file_path: path }), path.replaceAll('\\', '/'))
  await app.reload()
  await sleep(800) // the files are looked for after the library is read
  assert.equal(await textOf('.console-alert'), null)
  rmSync(path)
  await app.reload()
  await hasText('#console-library .console-alert', '!')
  assert.match(await textOf('#console-library'), /arquivo não encontrado/)
  await app.click('Configurações', '.app-console')
  await waitFor(() => app.evaluate(() => /arquivo não encontrado/.test(document.querySelector('#console-library').ariaLabel)), 'the warning in the bar')
  await toMenu()
})

test('the arrows go around the seals of the console', async () => {
  await app.evaluate(() => document.getElementById('console-investigations').focus())
  for (const id of ['library', 'settings', 'quit', 'investigations']) {
    await app.press('ArrowRight', 'ArrowRight', 39)
    await isFocused(`console-${id}`)
  }
  await app.press('ArrowLeft', 'ArrowLeft', 37)
  await isFocused('console-quit')
})

test('the version comes from the app, and its window gives the focus back', async () => {
  const { version, electron, changelog } = await app.evaluate(() => window.api.getVersionInfo())
  await hasText('#home-version', version)
  await clickOn('home-version')
  await hasText('dialog', `Você está usando a versão ${version}.`)
  await hasText('dialog', electron)
  await hasText('dialog', changelog['pt-BR'][0].groups[0].items[0])
  // The way out is at the start, and stays there while the news scroll
  await waitFor(() => app.evaluate(() => document.activeElement.textContent === 'Fechar'), 'the focus on the button to close')
  const closeTop = await app.evaluate(() => {
    const dialog = document.querySelector('dialog')
    dialog.scrollTop = dialog.scrollHeight
    return document.activeElement.getBoundingClientRect().top - dialog.getBoundingClientRect().top
  })
  assert.ok(closeTop >= 0 && closeTop < 60, `the button to close is at ${closeTop} px`)
  await shot('version-end')
  await app.evaluate(() => { document.querySelector('dialog').scrollTop = 0 })
  await shot('version')
  // It can be anything, as there may be no release yet and the computer may be offline: it only must answer
  await app.click('Verificar atualizações')
  await waitFor(() => app.evaluate(() => document.querySelector('dialog [role=status]').textContent !== ''), 'an answer', 15_000)
  await app.press(...ESCAPE)
  await isGone('dialog')
  await isFocused('home-version')
})

const setUpdate = (update) => app.evaluate(async (update) => {
  const { useUpdateStore } = await import('/src/state/update.store.ts')
  useUpdateStore.setState({ update })
}, update)

test('a new version lights the seal, and its window says what to do in each step', async () => {
  const buttons = () => app.evaluate(() => [...document.querySelectorAll('dialog .version-details button')].map((node) => node.textContent))
  const available = { status: 'available', version: '9.9.9', canInstall: true, hasFailed: false }
  await setUpdate(available)
  await hasText('#home-version', 'Atualizar')
  assert.equal(await app.evaluate(() => document.getElementById('home-version').ariaLabel), 'Versão 9.9.9 disponível: ver e atualizar')
  await clickOn('home-version')
  await hasText('dialog', 'A versão 9.9.9 está disponível.')
  assert.deepEqual(await buttons(), ['Atualizar agora', 'Ver o que muda'])
  await shot('update')
  await setUpdate({ ...available, hasFailed: true })
  await hasText('dialog [role=alert]', 'O download não terminou.')
  await setUpdate({ ...available, canInstall: false })
  await hasText('dialog', 'Esta cópia não se atualiza sozinha.')
  assert.deepEqual(await buttons(), ['Abrir a página de versões'])
  await setUpdate({ status: 'downloading', version: '9.9.9', percent: 42 })
  await hasText('dialog', '42%')
  assert.deepEqual(await buttons(), [])
  await shot('downloading')
  await setUpdate({ status: 'ready', version: '9.9.9' })
  await hasText('dialog', 'A versão 9.9.9 está pronta.')
  assert.deepEqual(await buttons(), ['Reiniciar e atualizar'])
  await app.press(...ESCAPE)
  await isGone('dialog')
  // The longest name of the seal, for the sizes below
  await setUpdate(available)
})

test('without its file, the music is off, says why, and M does nothing', async () => {
  const music = await app.evaluate(() => {
    const node = document.getElementById('home-music')
    return [node.ariaDisabled, node.ariaPressed, document.getElementById(node.getAttribute('aria-describedby')).textContent]
  })
  assert.deepEqual(music, ['true', 'false', 'A música do menu não veio com esta cópia do app.'])
  await clickOn('home-music')
  await app.press(...M)
  await sleep(300)
  assert.equal((await settings()).menuMusicEnabled, true)
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: nothing of the home screen is over another thing, in both languages`, async () => {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const push = (type) => app.evaluate(async (type) => {
      const { useMythosStore } = await import('/src/state/mythos.store.ts')
      useMythosStore.getState().dispatch(type === 'push_ended' ? { type, result: null } : { type })
    }, type)
    await push('push_started') // "Parar tudo" in sight
    for (const language of ['en-US', 'pt-BR']) {
      await clickOn('home-translate')
      await waitFor(() => app.evaluate((language) => document.documentElement.lang === language, language), language)
      await sleep(700)
      const { overlaps, small, outside } = await app.evaluate(() => {
        const nodes = [...document.querySelectorAll('.stop-all, .home-seal, .console-panel, .title-ink')]
        const boxes = nodes.map((node) => ({ name: node.id || node.className, box: node.getBoundingClientRect() }))
        const hits = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
        return {
          overlaps: boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => hits(a.box, b.box)).map((b) => `${a.name} / ${b.name}`)),
          small: [...document.querySelectorAll('.app-stage button')].filter((node) => Math.min(node.offsetWidth, node.offsetHeight) < 40).map((node) => node.id),
          outside: boxes.filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight).map(({ name }) => name)
        }
      })
      await shot(`${width}-${language}`)
      assert.deepEqual({ overlaps, small, outside }, { overlaps: [], small: [], outside: [] }, language)
    }
    await push('push_ended')
  })
}

test('the language changes at once and survives a reload', async () => {
  await app.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
  await clickOn('home-translate')
  await hasText('#console-investigations', 'Investigations')
  await waitFor(async () => (await settings()).locale === 'en-US', 'the language to be saved')
  await app.reload()
  await hasText('#console-settings', 'Settings')
  await app.evaluate(() => document.getElementById('console-settings').click())
  await heading('Settings')
  await app.press(...ESCAPE)
  await isGone('.module-frame')
  await clickOn('home-translate')
  await hasText('#console-settings', 'Configurações')
  assert.deepEqual(app.problems, [])
})

test('"Sair" saves what is pending and closes the app', async () => {
  const id = await app.evaluate(async () => {
    const [{ id }] = await window.api.getInvestigations()
    const { useSessionLogStore } = await import('/src/features/investigations/session-log.store.ts')
    useSessionLogStore.getState().addEntry(id, 'mythos_level_change', { level: 2 })
    return id
  })
  const countLevels = () => app.evaluate(async (id) => (await window.api.getSessionLog(id)).filter(({ event_type }) => event_type === 'mythos_level_change').length, id)
  assert.equal(await countLevels(), 0, 'still only in the memory')
  await clickOn('console-quit')
  await waitFor(() => app.evaluate(() => true).then(() => false, () => true), 'the window to close')

  // With a file for the music, which this time is there
  const music = join(dir, 'theme.wav')
  writeTone(music, { seconds: 1, amplitude: 0.01 })
  process.env.TENEBRISONA_MENU_MUSIC = music
  app = await launchApp(data).finally(() => delete process.env.TENEBRISONA_MENU_MUSIC)
  await app.reload()
  assert.equal(await countLevels(), 1)
})

test('M turns the music on and off, as the shortcuts ask, and not under a window', async () => {
  const isOn = (expected) => waitFor(async () => {
    const pressed = await app.evaluate(() => document.getElementById('home-music').ariaPressed)
    return pressed === String(expected) && (await settings()).menuMusicEnabled === expected
  }, `the music ${expected ? 'on' : 'off'}`)
  const setMode = (mode) => app.evaluate(async (mode) => (await import('/src/state/shortcuts.store.ts')).useShortcutsStore.getState().setMode(mode), mode)
  const altM = async () => {
    for (const type of ['rawKeyDown', 'keyUp']) await app.send('Input.dispatchKeyEvent', { type, key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77, modifiers: 1 })
  }
  await isOn(true)
  await app.press(...M)
  await isOn(false)
  await clickOn('home-music')
  await isOn(true)

  await clickOn('home-version')
  await app.press(...M)
  await app.press(...ESCAPE)
  await isGone('dialog')
  await setMode('alt')
  await app.press(...M)
  await sleep(300)
  await isOn(true)
  await altM()
  await isOn(false)
  await setMode('off')
  await app.press(...M)
  await altM()
  await sleep(300)
  await isOn(false)
  await setMode('on')
  await app.press(...M)
  await isOn(true)
  assert.deepEqual(app.problems, [])
})
