/**
 * The least of Foundry VTT that the module touches, with the module as the app writes it: a server, and a page for each
 * user in a browser of its own. Version 13 sends a query to one user; before it, the server gives a packet to everybody else.
 */
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

const PAGE = `<!doctype html><html data-state="idle"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/styles/tenebrisona.css"><button id="connect" style="width:200px;height:80px">Mesa</button><main id="journal"></main><script type="module">
const options = new URL(location).searchParams
const me = options.get('user')
const hooks = []
window.fire = (name, ...args) => hooks.filter((hook) => hook.name === name).forEach(({ listener }) => listener(...args))
const settings = window.settings = { enabled: true, port: Number(options.get('port')), token: options.get('token') ?? '' }
const listeners = {}
window.heard = []
window.notices = []
document.getElementById('connect').onclick = () => { document.documentElement.dataset.state = 'touched' }
const post = (packet) => fetch('/send', { method: 'POST', body: JSON.stringify(packet) })
const users = ['gm', 'ana', 'rui'].map((id) => ({
  id, name: id, isGM: id === 'gm', active: true,
  ...(options.get('version') === '13' && { query: async (name, data) => void post({ to: id, query: name, data }) })
}))
Object.assign(users, { get: (id) => users.find((user) => user.id === id), activeGM: users[0] })
const actor = (id, name, owner) => ({
  async setFlag(module, key, value) { this.flags = { [module]: { [key]: value } }; fire('updateActor', this, { flags: this.flags }) },
  id, uuid: 'Actor.' + id, name, type: 'character', isToken: false, hasPlayerOwner: true, items: [],
  system: { attribs: { san: { value: 60 } } }, testUserPermission: (user) => user.isGM || user.id === owner
})
window.CONFIG = { queries: {}, TextEditor: { enrichers: [] } }
const on = (name, listener) => hooks.push({ name, listener }) - 1
window.Hooks = { on, once: on, off: (name, id) => { hooks[id] = {} }, callAll: () => {} }
window.fromUuidSync = (uuid) => game.actors.find((actor) => actor.uuid === uuid) ?? null
/** The least of a window of Foundry: the module gives the element, and the window puts it inside. */
class ApplicationV2 {
  rendered = false
  async render() {
    this.element ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: this.constructor.DEFAULT_OPTIONS.id, className: this.constructor.DEFAULT_OPTIONS.classes.join(' ') }))
    const content = this.element.querySelector('.window-content') ?? this.element.appendChild(Object.assign(document.createElement('section'), { className: 'window-content' }))
    this._replaceHTML(await this._renderHTML(), content)
    this.rendered = true
  }
  async close() { this.element.remove(); this.element = null; this.rendered = false }
}
/** The least of a region: Foundry gives the fields of a behavior as properties, and calls it for each event. */
class Field { constructor(options = {}) { Object.assign(this, options) } }
class RegionBehaviorType { static _createEventsField(options) { return new Field(options) } }
window.CONST = { REGION_EVENTS: { TOKEN_ENTER: 'tokenEnter', TOKEN_EXIT: 'tokenExit', TOKEN_TURN_START: 'tokenTurnStart' } }
CONFIG.RegionBehavior = { dataModels: {}, typeIcons: {}, typeLabels: {} }
const macros = []
macros.create = async (data) => { macros.push(data); return data }
window.foundry = {
  applications: { api: { ApplicationV2 }, sheets: { RegionBehaviorConfig: class {} }, apps: { DocumentSheetConfig: { registerSheet() {} } } },
  data: { regionBehaviors: { RegionBehaviorType }, fields: { StringField: Field, BooleanField: Field } },
  documents: { RegionBehavior: {}, Macro: { implementation: macros } }
}
window.keys = {}
window.menus = {}
/** As the text editor does: each match of each pattern gives its place to an element, which is written again as HTML. */
window.showJournal = async (text) => {
  const page = document.getElementById('journal')
  page.textContent = text
  for (const { pattern, enricher } of CONFIG.TextEditor.enrichers) {
    let html = page.innerHTML
    for (const match of [...html.matchAll(pattern)]) html = html.replace(match[0], (await enricher(match)).outerHTML)
    page.innerHTML = html
  }
}
window.ui = { notifications: Object.fromEntries(['info', 'warn', 'error'].map((kind) => [kind, (text) => window.notices.push(text)])) }
const words = await (await fetch('/lang/' + (options.get('language') ?? 'en') + '.json')).json()
window.game = {
  user: users.get(me), users, actors: [actor('abc', 'Harvey Walters', 'ana'), actor('def', 'Irene Castro', 'rui')],
  combats: [], items: [], paused: false, modules: new Map([['tenebrisona-vtt', { version: options.get('module') ?? '2.0.0' }]]), system: { id: 'CoC7', version: '9.2' }, version: options.get('version'), i18n: { localize: (key) => key.split('.').reduce((value, part) => value?.[part], options.has('language') ? words : null) ?? key },
  socket: { on: (channel, listener) => { listeners[channel] = listener }, emit: (channel, data) => void post({ from: me, channel, data }) },
  macros, release: { generation: Number(options.get('version')) },
  keybindings: { register: (_, action, data) => { window.keys[action] = data } },
  settings: { registerMenu: (_, key, data) => { window.menus[key] = data }, set: async (_, key, value) => { settings[key] = value }, register: (_, key, { default: value }) => { settings[key] ??= value }, get: (_, key) => settings[key] }
}
new EventSource('/events?user=' + me).onmessage = ({ data }) => {
  const packet = JSON.parse(data)
  window.heard.push(packet.data)
  if (packet.query) CONFIG.queries[packet.query]?.(packet.data)
  else listeners[packet.channel]?.(packet.data)
}
window.leave = (id, isBack) => { users.get(id).active = isBack === true; fire('userConnected', users.get(id), isBack === true) }
await import('/scripts/main.mjs')
fire('init')
fire('ready')
window.isLoaded = true
</script></html>`

export async function openFoundryTable(folder) {
  const streams = new Map()
  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost')
    if (pathname === '/') return response.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE)
    const [, kind, name] = /^\/(scripts|styles|lang)\/([\w.-]+)$/.exec(pathname) ?? []
    if (kind) {
      const type = { scripts: 'text/javascript', styles: 'text/css', lang: 'application/json' }[kind]
      return response.writeHead(200, { 'Content-Type': type }).end(readFileSync(join(folder, kind, name)))
    }
    if (pathname === '/events') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      response.flushHeaders()
      return void streams.set(searchParams.get('user'), response)
    }
    if (pathname !== '/send') return response.writeHead(404).end()
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const text = Buffer.concat(chunks).toString()
    const { to, from } = JSON.parse(text)
    for (const [user, stream] of streams) if (to === undefined ? user !== from : user === to) stream.write(`data: ${text}\n\n`)
    response.writeHead(204).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    urlOf: (user, options) => `http://localhost:${server.address().port}/?${new URLSearchParams({ user, ...options })}`,
    close: () => {
      server.closeAllConnections()
      server.close()
    }
  }
}
