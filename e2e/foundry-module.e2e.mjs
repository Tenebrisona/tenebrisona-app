/** The module of Foundry in the browser of a Keeper, with the real app: the panel, the cues, the maps, and the cards and items of CoC7 9.2. */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import Database from 'better-sqlite3'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'
import { openFoundryTable } from './foundry-table.mjs'
import { openPhone } from './phone.mjs'

let dir, vite, app, table, keeper, player, address
const session = () => app.evaluate(async () => {
  const [people, tension, chase, pause] = await Promise.all([
    import('/src/state/investigators.store.ts'), import('/src/state/mythos.store.ts'), import('/src/state/chase.store.ts'), import('/src/features/session/session-mode.ts')
  ])
  const { level, isVacuum } = tension.useMythosStore.getState()
  const { isActive, style, role, distance, lastEvent } = chase.useChaseStore.getState()
  return { harvey: people.useInvestigatorsStore.getState().investigators[0], level, isVacuum, chase: { isActive, style, role, distance, lastEvent }, isPaused: pause.usePauseStore.getState().isPaused }
})
const until = (check, what) => waitFor(async () => check(await session()), what)
/** A click by the words of a button, in the panel or in the journal. */
const click = (words, root = '#tenebrisona-hud') => keeper.evaluate((words, root) => {
  const button = [...document.querySelectorAll(`${root} button`)].find((node) => !node.hidden && (node.getAttribute('aria-label') ?? node.textContent) === words)
  if (!button || button.matches(':disabled')) throw new Error(`No button "${words}"`)
  button.click()
}, words, root)
const pressed = () => keeper.evaluate(() => [...document.querySelectorAll('#tenebrisona-hud [aria-pressed="true"]')].map(({ textContent }) => textContent))
const shoot = async (name) => { if (process.env.E2E_SHOTS) await keeper.screenshot(join(process.env.E2E_SHOTS, `${name}.png`)) }

before(async () => {
  dir = createDataDir()
  const port = await new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
  writeFileSync(join(dir, 'choices.json'), JSON.stringify([dir]))
  vite = await startVite()
  const scream = join(dir, 'Grito.wav')
  writeTone(scream, { seconds: 2, frequency: 500 })
  app = await launchApp(join(dir, 'data'), { openFrom: join(dir, 'choices.json') })
  await app.evaluate(async (port, file_path) => {
    const { asset } = await window.api.importAsset({ file_path, title: 'Grito', type: 'sfx' })
    await window.api.updateAsset(asset.id, { favorite: 1 })
    const { id: investigation_id } = await window.api.createInvestigation({ title: 'A Casa Corbitt', type: 'oneshot', notes: '' })
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    await window.api.createInvestigator({ investigation_id, character_name: 'Harvey Walters', player_name: 'Ana', status: 'alive', mind })
    for (const [name, level] of [['O Porão', 3], ['A Rua', 1]]) {
      await window.api.createScene({
        investigation_id, name, notes: 'segredo', show_in_live: 1, kind: 'sequential', steps: [{ delay_ms: 0, kind: 'level', level }]
      })
    }
    await window.api.configureVtt({ enabled: true, port })
    await window.api.exportVttModule()
  }, port, scream.replaceAll('\\', '/'))
  await app.reload()
  await app.click('Investigações')
  await app.click('Abrir A Casa Corbitt')
  await app.click('Ao Vivo', '.session-modes')
  await app.waitForText('Harvey Walters')
  const db = new Database(join(dir, 'data', 'tenebrisona.db'), { readonly: true })
  const token = db.prepare("SELECT value FROM settings WHERE key = 'vtt_token'").get().value
  db.close()
  table = await openFoundryTable(join(dir, 'tenebrisona-vtt'))
  address = { version: '13', port, token, language: 'pt-BR' }
  ;[keeper, player] = await Promise.all([openPhone(table.urlOf('gm', address)), openPhone(table.urlOf('ana', { version: '13' }))])
  for (const page of [keeper, player]) await waitFor(() => page.evaluate(() => window.isLoaded === true), 'the module')
  await waitFor(() => keeper.evaluate(() => game.tenebrisona.state !== null), 'the session')
})
after(async () => {
  await Promise.all([keeper?.kill(), player?.kill()])
  table?.close()
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
})

test('the panel opens from the controls of the map, moves the session and follows it', async () => {
  const tools = await keeper.evaluate(() => {
    const [now, before] = [{ tokens: { tools: {} } }, [{ name: 'token', tools: [] }]]
    fire('getSceneControlButtons', now)
    fire('getSceneControlButtons', before)
    now.tokens.tools.tenebrisona.onChange()
    return [now.tokens.tools.tenebrisona.title, before[0].tools.length]
  })
  assert.deepEqual(tools, ['Console do Tenebrisona: no ar', 1])
  assert.deepEqual(await player.evaluate(() => {
    const controls = { tokens: { tools: {} } }
    fire('getSceneControlButtons', controls)
    return Object.keys(controls.tokens.tools)
  }), [])
  await waitFor(async () => (await pressed()).join() === 'I', 'the panel')
  assert.match(await keeper.evaluate(() => document.getElementById('tenebrisona-hud').textContent), /A Casa Corbitt.*60som limpo/)
  assert.deepEqual(await keeper.evaluate(() => [...document.querySelectorAll('#tenebrisona-hud .tenebrisona-list .tenebrisona-name')].map(({ textContent }) => textContent)), ['O Porão', 'A Rua'])
  await shoot('foundry-hud-stage')
  await click('Modo Diálogo')
  await waitFor(async () => (await pressed()).includes('Modo Diálogo'), 'the dialogue mode')
  await click('Modo Diálogo')
  await waitFor(async () => !(await pressed()).includes('Modo Diálogo'), 'the end of the dialogue mode')
  await click('Tensão & Fuga')

  await click('Mythos 2')
  await until(({ level }) => level === 2, 'the level')
  await click('Vácuo')
  await until(({ isVacuum }) => isVacuum, 'the vacuum')
  await waitFor(async () => (await pressed()).join() === 'II,Vácuo', 'the panel to follow')
  await shoot('foundry-hud')
  await click('Vácuo')
  await until(({ isVacuum }) => !isVacuum, 'the end of the vacuum')

  await click('Começar')
  await until(({ chase }) => chase.isActive && chase.style === 'foot', 'the chase')
  await waitFor(async () => (await pressed()).includes('3'), 'the distance')
  await click('Distância 2')
  await until(({ chase }) => chase.distance === 2, 'the hunters closer')
  await shoot('foundry-hud-chase')
  await click('Encerrar')
  await until(({ chase }) => !chase.isActive, 'the end')

  await click('Palco')
  await click('O Porão')
  await until(({ level }) => level === 3, 'the scene')
  await click('Parar tudo')
})

test('the cast loses Sanity in the panel, and answers the INT roll and the bout', async () => {
  await click('Elenco & Loucura')
  await click('Sanidade -5')
  await until(({ harvey }) => harvey.sanity === 55 && harvey.mind.phase.name === 'int_check', 'the loss')
  await waitFor(() => click('INT Passou').then(() => true, () => false), 'the INT roll in the panel')
  await until(({ harvey }) => harvey.mind.phase.name === 'bout_due', 'the bout that is due')
  await waitFor(() => keeper.evaluate(() => {
    const kind = document.querySelector('#tenebrisona-hud [aria-label="Tipo de surto"]')
    kind.value = 'mania'
    return !kind.hidden
  }), 'the kinds')
  await click('Abrir surto')
  await until(({ harvey }) => harvey.mind.phase.bout?.kind === 'mania', 'the bout')
  await waitFor(() => keeper.evaluate(() => document.querySelector('.tenebrisona-person').textContent.includes('Mania')), 'the panel to tell it')
  await shoot('foundry-hud-cast')
  // As it was, for the tests below
  await app.evaluate(async () => {
    const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
    const { investigators: [harvey] } = useInvestigatorsStore.getState()
    const mind = { sanity: 60, mythos: 0, dayStart: 60, dayLoss: 0, phase: { name: 'sane' } }
    useInvestigatorsStore.setState({ investigators: [{ ...harvey, sanity: 60, mind }] })
  })
  await until(({ harvey }) => harvey.mind.phase.name === 'sane', 'the beginning')
  await waitFor(() => keeper.evaluate(() => game.tenebrisona.state.investigators[0].phase === 'sane'), 'the tabletop to know')
})

test('the settings diagnose the bridge and show who is who', async () => {
  const read = () => keeper.evaluate(() => document.getElementById('tenebrisona-config').textContent)
  assert.equal(await keeper.evaluate(() => window.menus.config.restricted), true)
  await keeper.evaluate(() => void new window.menus.config.type().render({ force: true }))
  await waitFor(async () => /Conectado.*módulo 2\.0\.1.*A Casa Corbitt/.test(await read()), 'the diagnosis')
  assert.match(await read(), /Harvey Waltersligado à investigação.*Irene Castrofora da investigação/)
  assert.equal(await keeper.evaluate(() => document.getElementById('tenebrisona-config-token').type), 'password')
  await keeper.evaluate(() => document.querySelector('#tenebrisona-config .tenebrisona-cast').scrollIntoView())
  await shoot('foundry-config')
  await click('Importar / Sincronizar elenco com o Tenebrisona', '#tenebrisona-config')
  await waitFor(async () => /Irene Castroligado à investigação/.test(await read()), 'who was a stranger')

  // A sheet of nobody, not filled yet and with another name: the Keeper says who it is, and then fills it
  await keeper.evaluate(() => {
    const [model] = game.actors
    const sheet = { ...model, id: 'lor', uuid: 'Actor.lor', name: 'Lorean Aen', hasPlayerOwner: false, flags: {}, system: { attribs: { san: { value: null } } }, testUserPermission: (user) => user.isGM }
    game.actors.push(sheet)
    fire('createActor', sheet)
  })
  await app.evaluate(async () => {
    const mind = { sanity: 76, mythos: 0, dayStart: 76, dayLoss: 0, phase: { name: 'sane' } }
    const created = await window.api.createInvestigator({ investigation_id: 1, character_name: 'Lorean Aem', player_name: 'Lara', status: 'alive', mind })
    ;(await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().addInvestigator(created)
  })
  const lorean = () => app.evaluate(async () => (await import('/src/state/investigators.store.ts')).useInvestigatorsStore.getState().investigators.find((one) => one.character_name === 'Lorean Aem'))
  await waitFor(() => keeper.evaluate(() => {
    const select = document.querySelector('#tenebrisona-config select[aria-label="Quem é Lorean Aen no Tenebrisona"]')
    const option = [...(select?.options ?? [])].find(({ textContent }) => textContent === 'É Lorean Aem')
    if (!option) return false
    select.value = option.value
    select.dispatchEvent(new Event('change'))
    return true
  }), 'the choice')
  await shoot('foundry-config-choice')
  await click('Importar / Sincronizar elenco com o Tenebrisona', '#tenebrisona-config')
  await waitFor(async () => (await lorean()).external_id === 'Actor.lor', 'the link by hand')
  assert.equal((await lorean()).sanity, 76)
  await waitFor(async () => /Lorean Aenligado à investigação/.test(await read()), 'the sheet to show its link')
  await keeper.evaluate(() => {
    const sheet = game.actors.find(({ id }) => id === 'lor')
    for (const value of [70, 67]) {
      sheet.system.attribs.san.value = value
      fire('updateActor', sheet, { system: { attribs: { san: { value } } } })
    }
  })
  await waitFor(async () => { const { sanity, mind } = await lorean(); return sanity === 67 && mind.dayLoss === 3 }, 'the first Sanity and then the loss')
  await click('Testar / Reconectar agora', '#tenebrisona-config')
  await waitFor(async () => /Conectado/.test(await read()) && keeper.evaluate(() => game.tenebrisona.state !== null), 'the connection to come back')
  await keeper.evaluate(() => document.getElementById('tenebrisona-config').remove())
})

test('a region, a key, the hotbar, the playlists and a sheet reach the app', async () => {
  const played = () => app.evaluate(async () => (await window.api.getSessionLog(1)).length)
  assert.equal(typeof await played(), 'number')
  await keeper.evaluate(async () => {
    const Trigger = CONFIG.RegionBehavior.dataModels['tenebrisona-vtt.trigger']
    await Object.assign(new Trigger(), { action: 'scene', scene: 'A Rua', mythosLevel: '', playersOnly: true })._handleRegionEvent({ data: { token: { actor: game.actors[0] } } })
  })
  await until(({ level }) => level === 1, 'the scene of the region')
  await keeper.evaluate(() => window.keys.mythos2.onDown())
  await until(({ level }) => level === 2, 'the key')

  assert.equal(await keeper.evaluate(async () => {
    game.user.assignHotbarMacro = async (macro) => { window.placed = macro }
    fire('hotbarDrop', {}, { type: 'Tenebrisona', action: 'effect', id: 1, name: 'Grito', cue: 'effect:Grito' }, 1)
    await new Promise((resolve) => setTimeout(resolve, 100))
    return window.placed.command
  }), 'game.tenebrisona.cue("effect:Grito")')
  assert.equal(await keeper.evaluate(() => game.tenebrisona.cue('effect:Grito')), true)
  await waitFor(() => keeper.evaluate(() => game.tenebrisona.state.effects[0].isPlaying), 'the scream')

  await keeper.evaluate(() => {
    const box = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'foundry' }))
    box.innerHTML = '<section id="list"><header class="directory-header"></header></section><form id="sheet" style="position:relative;height:420px"><header class="window-header" style="display:flex"><h1 style="flex:1">Harvey</h1><button type="button" class="header-control">x</button></header></form>'
    fire('renderPlaylistDirectory', {}, document.getElementById('list'))
    fire('renderActorSheetV2', { document: game.actors[0] }, document.getElementById('sheet'))
  })
  await click('Vácuo', '#list')
  await until(({ isVacuum }) => isVacuum, 'the vacuum of the plate')
  await waitFor(() => keeper.evaluate(() => document.querySelector('#list [aria-pressed="true"]') !== null), 'the plate to follow')
  await click('Vácuo', '#list')
  await until(({ isVacuum }) => !isVacuum, 'the end of the vacuum')
  await keeper.evaluate(() => document.querySelector('.tenebrisona-seal').click())
  assert.match(await keeper.evaluate(() => document.querySelector('.tenebrisona-seal').textContent), /✓ Tenebrisona/)
  await shoot('foundry-sheet')
  assert.deepEqual(await keeper.evaluate(() => {
    const menu = document.querySelector('.tenebrisona-menu')
    const seal = document.querySelector('.tenebrisona-seal')
    // Foundry closes the sheet with the key that reaches the window
    let reached = 0
    const count = () => reached++
    window.addEventListener('keydown', count)
    const press = () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    const steps = [menu.contains(document.activeElement)]
    press()
    steps.push(menu.hidden, document.activeElement === seal, reached)
    press()
    steps.push(reached)
    seal.click()
    document.querySelector('#sheet h1').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    steps.push(menu.hidden)
    window.removeEventListener('keydown', count)
    return steps
  }), [true, true, true, 0, 1, true])
  await keeper.evaluate(() => document.getElementById('foundry').remove())
  await keeper.evaluate(() => game.tenebrisona.setMythosLevel(1))
  await until(({ level }) => level === 1, 'the level as it was')
})

test('a cue in a journal is a button for the Keeper, and nothing for the players', async () => {
  const text = 'A porta range. @Tenebrisona[scene:A Rua]{Voltar à rua} @Tenebrisona[mythos:2] @Tenebrisona[dance]{Dançar} Fim.'
  for (const page of [keeper, player]) await page.evaluate((text) => window.showJournal(text), text)
  assert.equal(await player.evaluate(() => document.getElementById('journal').textContent.replace(/\s+/g, ' ')), 'A porta range. Fim.')
  assert.deepEqual(await keeper.evaluate(() => [...document.querySelectorAll('#journal .tenebrisona-cue')].map((node) => [node.tagName, node.textContent])), [
    ['BUTTON', 'Voltar à rua'], ['BUTTON', 'mythos:2'], ['SPAN', 'Dançar']
  ])
  await click('Voltar à rua', '#journal')
  await until(({ level }) => level === 1, 'the scene')
  await waitFor(() => keeper.evaluate(() => document.querySelector('#journal .is-done') !== null), 'the sign that it was done')
  await shoot('foundry-journal')
  await waitFor(() => keeper.evaluate(() => document.querySelector('#journal .is-done') === null), 'the sign to leave')
  await click('mythos:2', '#journal')
  await until(({ level }) => level === 2, 'the level')

  // The same words in the chat, from a player and from the Keeper
  const say = (author) => keeper.evaluate((author) => {
    game.messages = new Map([['m', { author: game.users.get(author) }]])
    document.getElementById('journal').dataset.messageId = 'm'
    document.querySelector('#journal button').click()
  }, author)
  await say('ana')
  await waitFor(() => keeper.evaluate(() => window.notices.some((text) => text.startsWith('Este botão não foi escrito'))), 'the refusal')
  assert.equal((await session()).level, 2)
  await say('gm')
  await until(({ level }) => level === 1, 'the scene again')
})

for (const kind of ['AppV2', 'AppV1']) {
  test(`the settings of a map offer the scenes (${kind})`, async () => {
    const fields = await keeper.evaluate((kind) => {
      const form = document.createElement('form')
      form.innerHTML = '<div class="tab"><fieldset><div class="form-group"><select name="playlist"></select></div></fieldset></div>'
      document.body.append(form)
      const flags = { 'tenebrisona-vtt': { sceneName: 'Antiga', mythosLevel: '3' } }
      const args = kind === 'AppV2' ? [{ id: 'x', document: { flags } }, form] : [{ id: 'x', object: { flags } }, [form]]
      fire('renderSceneConfig', ...args)
      fire('renderSceneConfig', ...args)
      const data = Object.fromEntries(new FormData(form))
      const options = [...form.querySelectorAll('[id$="sceneName"] option')].map(({ textContent }) => textContent)
      const isNested = form.querySelector('fieldset fieldset') !== null
      const labels = [...form.querySelectorAll('label')].map((label) => [label.textContent, form.querySelector(`[id="${label.htmlFor}"]`) !== null])
      form.remove()
      return { data, options, labels, isNested }
    }, kind)
    assert.deepEqual(fields.options, ['Nenhuma', 'O Porão', 'A Rua', 'Digitar outro nome…'])
    assert.equal(fields.isNested, false)
    assert.deepEqual(fields.data, { 'flags.tenebrisona-vtt.sceneName': 'Antiga', 'flags.tenebrisona-vtt.mythosLevel': '3' })
    assert.deepEqual(fields.labels, [['Tenebrisona: Cena ao ativar mapa', true], ['Nível do Mythos ao ativar', true], ['Parar a playlist do Foundry ao ativar', true]])
  })
}

test('a map that is activated plays its scene', async () => {
  await keeper.evaluate(() => fire('updateScene', { flags: { 'tenebrisona-vtt': { sceneName: 'o porao' } } }, { active: true }))
  await until(({ level }) => level === 3, 'the scene of the map')
})

test('a Sanity card goes from the INT roll to the end of the bout, and the Mythos takes no false loss', async () => {
  const card = (changed) => keeper.evaluate((changed) => {
    window.card = { ...window.card, as: 'CoC7SanCheckCard', actorUuid: 'Actor.abc', ...changed }
    fire('updateChatMessage', { id: 'san', flags: { CoC7: { load: window.card } } }, { flags: { CoC7: { load: changed } } })
  }, changed)
  const sheet = (value) => keeper.evaluate((value) => {
    game.actors[0].system.attribs.san.value = value
    fire('updateActor', game.actors[0], { system: { attribs: { san: { value } } } })
  }, value)
  await sheet(54)
  await until(({ harvey }) => harvey.mind.phase.name === 'int_check', 'the INT roll')
  await card({ intRolled: true, temporaryInsane: true })
  await until(({ harvey }) => harvey.mind.phase.name === 'bout_due', 'the answer')
  await card({ boutOfMadnessResolved: true, boutRealTime: true, boutDuration: 6, boutResult: { name: '', description: 'Fuga em pânico: corre com violência' } })
  await until(({ harvey }) => harvey.mind.phase.bout?.kind === 'flee' && harvey.mind.phase.bout.rounds === 6, 'the bout')
  await card({ boutOfMadnessOver: true })
  await until(({ harvey }) => harvey.mind.phase.name === 'latent', 'the end of the bout')

  await keeper.evaluate(() => {
    const [actor] = game.actors
    const item = { type: 'skill', name: 'Mythos de Cthulhu', parent: actor, system: { value: 50 } }
    actor.items = [item]
    actor.system.attribs.san.value = 49
    fire('updateItem', item, { system: { value: 50 } })
  })
  await until(({ harvey }) => harvey.mind.mythos === 50 && harvey.sanity === 49, 'the new maximum')
  assert.equal((await session()).harvey.mind.phase.name, 'latent')
})

test('the chase of the system runs the one of the app, until the Keeper turns it off', async () => {
  const chase = (route, started = true, changed = false) => keeper.evaluate((route, started, changed) => {
    fire('updateItem', {
      id: 'c', type: 'chase', parent: null,
      system: {
        started, vehicle: true, participants: [{ uuid: 'h', docUuid: 'Actor.abc', chaser: false }, { uuid: 'n', docUuid: 'Actor.npc', chaser: true }],
        locations: { list: route.map((participants) => ({ participants })) }
      }
    }, { system: changed ? { started } : {} })
  }, route, started, changed)
  await chase([['n'], [], [], ['h']], true, true)
  await until(({ chase }) => chase.isActive && chase.style === 'vehicle' && chase.role === 'flee' && chase.distance === 3, 'the chase')
  await chase([[], [], ['n'], ['h']])
  await until(({ chase }) => chase.distance === 1, 'the hunters closer')
  await chase([[], [], [], ['h', 'n']])
  await chase([], false, true)
  await until(({ chase }) => !chase.isActive && chase.lastEvent === 'caught', 'the capture')

  await app.evaluate(async () => (await import('/src/state/vtt.store.ts')).useVttStore.getState().configure({ autoChase: false }))
  await chase([['n'], ['h']], true, true)
  await keeper.evaluate(() => game.tenebrisona.setMythosLevel(1))
  await until(({ level }) => level === 1, 'the next event')
  assert.equal((await session()).chase.isActive, false)
  assert.equal((await app.evaluate(() => window.api.getSettings())).vttAutoChase, false)
})

test('Foundry pauses the clock of the session only when asked, and an old module is told to the Keeper', async () => {
  await keeper.evaluate(() => { window.settings.autoPause = true; fire('pauseGame', true) })
  await until(({ isPaused }) => isPaused, 'the pause')
  await keeper.evaluate(() => fire('pauseGame', false))
  await until(({ isPaused }) => !isPaused, 'the session to go on')

  await app.click('Configurações')
  await app.click('Mesa Conectada', '.settings-tabs')
  await app.waitForText('Conectado — Foundry VTT 13 (CoC7 9.2) · v2.0.1')
  const isWarned = () => app.evaluate(() => document.body.textContent.includes('O módulo do Foundry é de uma versão antiga.'))
  assert.equal(await isWarned(), false)
  await keeper.kill()
  keeper = await openPhone(table.urlOf('gm', { ...address, module: '1.1.0' }))
  await waitFor(isWarned, 'the warning')
  for (const [width, height] of process.env.E2E_SHOTS ? [[800, 600], [1280, 720]] : []) {
    await app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await app.evaluate(() => document.querySelector('.settings-vtt').scrollIntoView())
    await app.screenshot(join(process.env.E2E_SHOTS, `vtt-outdated-${width}.png`))
  }
  assert.deepEqual([app.problems, keeper.problems, player.problems], [[], [], []])
})
