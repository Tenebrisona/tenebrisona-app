/** The window of the settings: the bridge, what is sent by itself, and who is linked to whom. */
import { createRows, icon, make, write } from './dom.mjs'
import { createWindow } from './hud.mjs'
import { button, createInvestigationPicker } from './parts.mjs'

/** What the module sends by itself, by what it is about. */
export const AUTOMATIONS = { rolls: ['autoSanity', 'autoPush'], table: ['autoCombat', 'autoChase', 'autoPause'] }
const PORTS = { min: 1024, max: 65535 }

/**
 * `readDiagnosis` gives `{ status, appVersion, moduleVersion }`, `readPairs` the characters, `saveSetting` keeps a value
 * in this browser, and `reconnect` tries again at once.
 */
export function createConfigPanel({ text, perform, readSetting, saveSetting, reconnect, readDiagnosis, readLobby, readPairs, isConnected, importParty }) {
  const field = (key, input, ...rest) => {
    input.id = `tenebrisona-config-${key}`
    return make('div', { class: 'form-group' }, make('label', { for: input.id }, text(`Settings.${key}.name`)),
      make('div', { class: 'form-fields' }, input, ...rest), make('p', { class: 'hint' }, text(`Settings.${key}.hint`)))
  }
  const checks = new Map()
  const check = (key) => {
    const input = make('input', { type: 'checkbox' })
    input.addEventListener('change', () => void saveSetting(key, input.checked))
    checks.set(key, input)
    return field(key, input)
  }
  const section = (key, ...children) => make('fieldset', {}, make('legend', {}, text(`Config.${key}`)), ...children)

  const token = make('input', { type: 'password', autocomplete: 'off', spellcheck: 'false' })
  const eye = icon('fa-eye')
  const show = button(eye, () => {
    const isHidden = token.type === 'password'
    token.type = isHidden ? 'text' : 'password'
    eye.className = `fa-solid ${isHidden ? 'fa-eye-slash' : 'fa-eye'}`
    show.setAttribute('aria-pressed', String(isHidden))
  }, { 'aria-label': text('Config.showToken'), title: text('Config.showToken'), 'aria-pressed': 'false' })
  token.addEventListener('change', () => void saveSetting('token', token.value.trim()))
  const port = make('input', { type: 'number', ...PORTS, step: 1 })
  const savePort = () => {
    const value = port.valueAsNumber
    if (Number.isInteger(value) && value >= PORTS.min && value <= PORTS.max) return saveSetting('port', value)
    port.value = readSetting('port')
  }
  port.addEventListener('change', () => void savePort())
  // Enter would send the form that Foundry may have around it
  for (const input of [token, port]) input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); input.blur() } })
  const test = button([icon('fa-plug-circle-bolt'), text('Config.test')], async () => {
    await saveSetting('token', token.value.trim())
    await savePort()
    reconnect()
  })

  const status = make('strong')
  const why = make('p', { class: 'tenebrisona-note' })
  const versions = make('p')
  const investigation = make('p')
  const picker = createInvestigationPicker({ text, perform })
  const diagnosis = make('div', { role: 'status' }, status, why, versions, investigation)

  const nobody = make('p', { class: 'tenebrisona-note' }, text('Config.nobody'))
  const table = make('ul', { class: 'tenebrisona-cast' })
  const updatePairs = createRows(table, () => {
    const name = make('strong', { class: 'tenebrisona-name' })
    const link = make('span', { class: 'tenebrisona-sign' })
    const players = make('p')
    const loose = make('p', { class: 'tenebrisona-warning' }, icon('fa-link-slash'), text('Config.looseToken'))
    return {
      node: make('li', { class: 'tenebrisona-person' }, make('div', { class: 'tenebrisona-controls' }, name, link), players, loose),
      update(pair) {
        write(name, pair.name)
        write(link, text(`Config.link_${pair.link}`))
        link.className = `tenebrisona-sign is-${pair.link === 'linked' ? 'live' : 'waiting'}`
        write(players, pair.players.length === 0 ? text('Config.noPlayer')
          : pair.players.map((player) => `${player.name}: ${text(player.isReady ? 'Config.listenerReady' : 'Config.listenerWaiting')}`).join(' · '))
        loose.hidden = !pair.hasLooseToken
      }
    }
  })
  const importAll = button([icon('fa-users'), text('Config.import')], () => void importParty())

  const element = make('div', { class: 'tenebrisona-panel tenebrisona-config standard-form' },
    section('connection', check('enabled'), field('token', token, show), field('port', port), test),
    section('diagnosis', diagnosis, picker.node),
    section('cast', nobody, table, importAll),
    ...Object.entries(AUTOMATIONS).map(([key, settings]) => section(key, ...settings.map(check))))

  function update() {
    for (const [key, input] of checks) input.checked = readSetting(key) === true
    // Not while they are being typed
    if (document.activeElement !== token) token.value = readSetting('token')
    if (document.activeElement !== port) port.value = readSetting('port')

    const { status: current, appVersion, moduleVersion } = readDiagnosis()
    write(status, text(`Diagnosis.${current}`))
    status.className = `tenebrisona-sign is-${current === 'connected' ? 'live' : 'off'}`
    write(why, text(`Diagnosis.${current}_why`))
    why.hidden = why.textContent === ''
    // An app from before the lobby does not say its version
    write(versions, text('Config.versions', { app: appVersion ?? (current === 'connected' ? text('Config.oldApp') : '—'), module: moduleVersion ?? '—' }))
    const lobby = readLobby()
    write(investigation, text('Config.investigation', { title: lobby?.activeInvestigation?.title ?? text('Config.none') }))
    picker.update(lobby, isConnected())
    picker.node.hidden = !isConnected()

    const pairs = readPairs()
    updatePairs(pairs)
    nobody.hidden = pairs.length > 0
    importAll.disabled = pairs.length === 0 || !pairs.some(({ link }) => link !== 'unknown')
  }
  update()
  return { element, update }
}

export function createConfigWindow(context) {
  let panel = null
  const refresh = () => panel?.update()
  const { getClass } = createWindow({
    id: 'tenebrisona-config', title: context.title, icon: 'fa-masks-theater', width: 560, height: 720, refresh,
    build: () => {
      panel = createConfigPanel(context)
      return panel.element
    }
  })
  return { getClass, refresh }
}
