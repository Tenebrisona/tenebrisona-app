#!/usr/bin/env node
/**
 * Tenebrisona Archivist, the bot of the community server. How to run it, and what each option does: README.md.
 *
 *   $env:DISCORD_BOT_TOKEN = "..."
 *   npm run archivist -- --with-members --with-reactions
 */
import { parseArgs } from 'node:util'
import { REST } from '@discordjs/rest'
import { GatewayIntentBits, Routes } from 'discord-api-types/v10'
import { COMMANDS, createBot } from './lib/bot.mjs'
import { postRolesPanel } from './lib/community.mjs'
import { createGateway } from './lib/gateway.mjs'
import { createFeed, DEFAULT_POLL_MINUTES } from './lib/github-feed.mjs'
import { createDirectory } from './lib/guild.mjs'
import { openState } from './lib/state.mjs'

const log = (...parts) => console.log('[Archivist]', ...parts)
const warn = (...parts) => console.warn('[Archivist]', ...parts)

const { values: options } = parseArgs({
  options: {
    'post-roles-panel': { type: 'boolean', default: false },
    'with-members': { type: 'boolean', default: process.env.ARCHIVIST_MEMBERS_INTENT === '1' },
    'with-reactions': { type: 'boolean', default: false },
    'no-github': { type: 'boolean', default: false },
    'poll-minutes': { type: 'string', default: String(DEFAULT_POLL_MINUTES) }
  }
})
const token = process.env.DISCORD_BOT_TOKEN
const pollMinutes = Number(options['poll-minutes'])
if (!token || !Number.isFinite(pollMinutes)) {
  console.error(token
    ? '--poll-minutes needs a number.'
    : 'DISCORD_BOT_TOKEN is missing. In PowerShell:\n  $env:DISCORD_BOT_TOKEN = "your_token"\n  npm run archivist')
  process.exit(1)
}

const rest = new REST({ version: '10', timeout: 15_000, retries: 2 }).setToken(token)
const directory = createDirectory(rest)
const state = await openState(undefined, warn)
const bot = createBot({ rest, directory, state, warn })
let feed
let isReady = false

const gateway = createGateway({
  token, rest,
  intents: GatewayIntentBits.Guilds |
    (options['with-members'] ? GatewayIntentBits.GuildMembers : 0) |
    (options['with-reactions'] ? GatewayIntentBits.GuildMessageReactions : 0),
  onWarning: warn,
  onFatal: (reason) => {
    console.error(`[Archivist] ${reason}`)
    process.exit(1)
  },
  onDispatch: (payload) => bot.dispatch(payload),
  async onReady({ user, application, guilds }) {
    bot.setId(user.id)
    log(`Online as ${user.username}.`)
    // It also comes after a connection that could not be resumed
    if (isReady) return
    isReady = true
    const guildIds = process.env.DISCORD_GUILD_ID ? [process.env.DISCORD_GUILD_ID] : guilds.map(({ id }) => id)
    for (const guildId of guildIds) {
      try {
        await rest.put(Routes.applicationGuildCommands(application.id, guildId), { body: COMMANDS })
        log(`${COMMANDS.length} commands in the server ${guildId}.`)
        if (options['post-roles-panel']) await postRolesPanel(guildId, { rest, directory, botId: user.id, log })
      } catch (error) {
        warn(`Could not prepare the server ${guildId}:`, error.message)
      }
    }
    // The news go to one server only
    if (!options['no-github'] && guildIds[0]) {
      feed = createFeed({ rest, directory, guildId: guildIds[0], state, token: process.env.GITHUB_TOKEN, warn })
      feed.start(pollMinutes)
    }
    log('Listening. Ctrl+C stops it.')
  }
})

let isClosing = false
async function shutdown() {
  if (isClosing) return
  isClosing = true
  feed?.stop()
  await gateway.close()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

try {
  await gateway.connect()
} catch (error) {
  console.error('[Archivist] Could not connect:', error?.message ?? error)
  process.exit(1)
}
