/**
 * The least of Foundry VTT that the module touches, with the module as the app writes it: a server, and a page for each
 * user in a browser of its own. Version 13 sends a query to one user; before it, the server gives a packet to everybody else.
 */
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

const PAGE = `<!doctype html><html data-state="idle"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><button id="connect" style="width:200px;height:80px">Mesa</button><script type="module">
const options = new URL(location).searchParams
const me = options.get('user')
const hooks = {}
const settings = { enabled: true, port: Number(options.get('port')), token: options.get('token') ?? '' }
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
  id, uuid: 'Actor.' + id, name, type: 'character', isToken: false, hasPlayerOwner: true, items: [],
  system: { attribs: { san: { value: 60 } } }, testUserPermission: (user) => user.isGM || user.id === owner
})
window.CONFIG = { queries: {} }
window.Hooks = { on: (name, listener) => { hooks[name] = listener }, once: (name, listener) => { hooks[name] = listener }, callAll: () => {} }
window.ui = { notifications: Object.fromEntries(['info', 'warn', 'error'].map((kind) => [kind, (text) => window.notices.push(text)])) }
window.game = {
  user: users.get(me), users, actors: [actor('abc', 'Harvey Walters', 'ana'), actor('def', 'Irene Castro', 'rui')],
  combats: [], modules: new Map(), system: { id: 'CoC7' }, version: options.get('version'), i18n: { localize: (key) => key },
  socket: { on: (channel, listener) => { listeners[channel] = listener }, emit: (channel, data) => void post({ from: me, channel, data }) },
  settings: { register: (_, key, { default: value }) => { settings[key] ??= value }, get: (_, key) => settings[key] }
}
new EventSource('/events?user=' + me).onmessage = ({ data }) => {
  const packet = JSON.parse(data)
  window.heard.push(packet.data)
  if (packet.query) CONFIG.queries[packet.query]?.(packet.data)
  else listeners[packet.channel]?.(packet.data)
}
window.leave = (id, isBack) => { users.get(id).active = isBack === true; hooks.userConnected?.(users.get(id), isBack === true) }
await import('/scripts/main.mjs')
hooks.ready()
window.isLoaded = true
</script></html>`

export async function openFoundryTable(folder) {
  const streams = new Map()
  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost')
    if (pathname === '/') return response.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE)
    if (pathname.startsWith('/scripts/')) {
      return response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(readFileSync(join(folder, 'scripts', pathname.slice('/scripts/'.length))))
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
