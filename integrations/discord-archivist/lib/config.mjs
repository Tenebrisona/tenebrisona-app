/** What the bot reads from the command line and from the environment. In the cloud, the variables are enough. */
import { parseArgs } from 'node:util'
import { DEFAULT_POLL_MINUTES } from './github-feed.mjs'
import { DEFAULT_STATE_PATH } from './state.mjs'

const SWITCHES = {
  'post-roles-panel': 'ARCHIVIST_POST_ROLES_PANEL',
  'with-members': 'ARCHIVIST_MEMBERS_INTENT',
  'with-reactions': 'ARCHIVIST_REACTIONS_INTENT',
  'ensure-channels': 'ARCHIVIST_ENSURE_CHANNELS',
  autopilot: 'ARCHIVIST_AUTOPILOT',
  'no-github': 'ARCHIVIST_NO_GITHUB'
}
const isOn = (value) => /^(1|true|yes|on)$/i.test(value?.trim() ?? '')

export function readConfig(argv, env) {
  const { values } = parseArgs({
    args: argv,
    options: { ...Object.fromEntries(Object.keys(SWITCHES).map((name) => [name, { type: 'boolean' }])), 'poll-minutes': { type: 'string' } }
  })
  const token = env.DISCORD_BOT_TOKEN?.trim()
  if (!token) throw new Error('DISCORD_BOT_TOKEN is missing. In PowerShell:\n  $env:DISCORD_BOT_TOKEN = "your_token"\n  npm run archivist')
  const communityGuildId = env.DISCORD_GUILD_ID?.trim() || undefined
  if (communityGuildId && !/^\d{17,20}$/.test(communityGuildId)) throw new Error('DISCORD_GUILD_ID must be the id of the server, with only digits.')
  const pollMinutes = Number(values['poll-minutes'] ?? (env.ARCHIVIST_POLL_MINUTES?.trim() || DEFAULT_POLL_MINUTES))
  if (!Number.isFinite(pollMinutes)) throw new Error('--poll-minutes and ARCHIVIST_POLL_MINUTES need a number.')

  const on = (name) => values[name] ?? isOn(env[SWITCHES[name]])
  return {
    token, communityGuildId, pollMinutes,
    githubToken: env.GITHUB_TOKEN?.trim() || undefined,
    statePath: env.ARCHIVIST_STATE_PATH?.trim() || DEFAULT_STATE_PATH,
    isAutopilot: on('autopilot'),
    postRolesPanel: on('post-roles-panel') || on('autopilot'),
    withMembers: on('with-members'),
    withReactions: on('with-reactions'),
    ensureChannels: on('ensure-channels') || on('autopilot'),
    withGitHub: !on('no-github')
  }
}
