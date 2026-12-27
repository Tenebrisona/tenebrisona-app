import { createDirectory } from './guild.mjs'
import { createOnce } from './bot.mjs'
import { openState } from './state.mjs'

export const GUILD = '1'
const names: [string, number][] = [
  ['announcements', 5], ['changelog', 5], ['keepers-lounge', 0], ['salao-dos-guardioes', 0], ['session-tales', 0], ['soundcraft-and-scenes', 0],
  ['github-feed', 0], ['open-source-dev', 0], ['server-logs', 0], ['welcome-and-rules', 0], ['help-and-support', 15], ['🎲 Arkham Table (Playtest)', 2]
]
export const CHANNELS = [
  ...names.map(([name, type]) => ({ id: `c-${name}`, name, type })),
  { id: 'c-packs-and-voices', name: 'packs-and-voices', type: 15, available_tags: [{ id: 't-voice', name: 'Voice Preset' }, { id: 't-cc0', name: 'CC0' }, { id: 't-by', name: 'CC BY 4.0' }] }
]
export const ROLES = ['Archivist', 'Maintainer', 'Tenebrisona Archivist', 'Sound Alchemist', 'Automaton', 'Keeper', '🔔 Releases', '🔔 Packs & Voices', '🔔 Playtests', '🇧🇷 Português', '🌐 English']
  .map((name) => ({ id: `r-${name}`, name }))

export interface Call { method: string; route: string; body: any; files?: any[] } // eslint-disable-line @typescript-eslint/no-explicit-any
type Answer = unknown | ((call: Call) => unknown)

/** A server like ours. `answers` are for the routes that a test cares about; one that throws is a refusal of Discord. */
export async function fakeDiscord(answers: Record<string, Answer> = {}) {
  const calls: Call[] = []
  let ids = 0
  const all: Record<string, Answer> = { 'get /guilds/1/roles': ROLES, 'get /guilds/1/channels': CHANNELS, 'get /users/@me': { id: 'bot' }, ...answers }
  const request = (method: string) => async (route: string, { body, files }: Partial<Call> = {}) => {
    const call = { method, route, body, files }
    calls.push(call)
    const answer = all[`${method} ${route}`]
    if (typeof answer === 'function') return answer(call)
    if (answer !== undefined) return answer
    if (method === 'post' && route.endsWith('/messages')) return { id: `m${++ids}`, channel_id: route.split('/')[2], flags: 0, author: { id: 'bot' }, ...body }
    return method === 'get' ? [] : {}
  }
  const rest = { get: request('get'), post: request('post'), put: request('put'), patch: request('patch'), delete: request('delete') }
  return {
    rest, calls, answers: all,
    directory: createDirectory(rest), state: await openState(null), once: createOnce(), warn: () => {}, botId: 'bot', communityGuildId: GUILD,
    sentTo: (name: string) => calls.filter(({ method, route }) => method === 'post' && route === `/channels/c-${name}/messages`).map(({ body }) => body),
    crossposts: () => calls.filter(({ route }) => route.endsWith('/crosspost')).map(({ route }) => route)
  }
}
