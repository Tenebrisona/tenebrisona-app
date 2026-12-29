#!/usr/bin/env node
/**
 * Tenebrisona Archivist, the bot of the community server. How to run it, and what each option does: README.md.
 *
 *   $env:DISCORD_BOT_TOKEN = "..."
 *   npm run archivist -- --with-members --with-reactions
 */
import { REST } from '@discordjs/rest'
import { GatewayIntentBits } from 'discord-api-types/v10'
import { heraldRelease, keepBoard, tendPlaytests, writeDigest } from './lib/almanac.mjs'
import { createBot } from './lib/bot.mjs'
import { followIssues } from './lib/bridge.mjs'
import { tendForums } from './lib/care.mjs'
import { syncCommands } from './lib/commands.mjs'
import { postRolesPanel } from './lib/community.mjs'
import { readConfig } from './lib/config.mjs'
import { createGateway } from './lib/gateway.mjs'
import { createFeed } from './lib/github-feed.mjs'
import { createDirectory } from './lib/guild.mjs'
import { watchHealth } from './lib/health.mjs'
import { callRitual } from './lib/ritual.mjs'
import { createRounds } from './lib/rounds.mjs'
import { ensureSealedArchive } from './lib/sealed-archive.mjs'
import { createShutdown } from './lib/shutdown.mjs'
import { openState } from './lib/state.mjs'
import { tendTables } from './lib/tables.mjs'
import { raiseWards } from './lib/wards.mjs'

const log = (...parts) => console.log('[Archivist]', ...parts)
const warn = (...parts) => console.warn('[Archivist]', ...parts)

let config
try {
  config = readConfig(process.argv.slice(2), process.env)
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
const { communityGuildId } = config

const rest = new REST({ version: '10', timeout: 15_000, retries: 2 }).setToken(config.token)
const directory = createDirectory(rest)
const state = await openState(config.statePath, warn)
// A disk that refuses to write is better known now than after a restart
await state.flush().catch((error) => warn(`Cannot write ${config.statePath}, so nothing will be remembered after a restart: ${error.message}`))
const shared = { rest, directory, state, warn, log, communityGuildId, isAutopilot: config.isAutopilot, githubToken: config.githubToken, fetch: globalThis.fetch, now: Date.now }
const bot = createBot(shared)
let rounds
const feed = communityGuildId && config.withGitHub
  ? createFeed({ rest, directory, guildId: communityGuildId, state, token: config.githubToken, warn })
  : undefined
let isReady = false

/** What only the community server gets. One that fails does not stop the others. */
async function prepareCommunity(botId) {
  const tasks = [
    config.ensureChannels && ['#sealed-archive', () => ensureSealedArchive(communityGuildId, { rest, directory, botId, log })],
    config.isAutopilot && ['AutoMod', () => raiseWards(shared)],
    config.postRolesPanel && ['The panel of seals', () => postRolesPanel(communityGuildId, { rest, directory, botId, log })]
  ].filter(Boolean)
  for (const [name, task] of tasks) await task().catch((error) => warn(`${name}: ${error.message}`))
}

const gateway = createGateway({
  token: config.token, rest,
  intents: GatewayIntentBits.Guilds |
    (config.withMembers ? GatewayIntentBits.GuildMembers : 0) |
    (config.withReactions ? GatewayIntentBits.GuildMessageReactions : 0),
  onWarning: warn,
  onFatal: (reason) => {
    console.error(`[Archivist] ${reason}`)
    void shutdown(1)
  },
  onDispatch: (payload) => bot.dispatch(payload),
  async onReady({ user, application, guilds }) {
    bot.setId(user.id)
    log(`Online as ${user.username}.`)
    // It also comes after a connection that could not be resumed
    if (isReady) return
    isReady = true
    await syncCommands({ rest, applicationId: application.id, guildIds: guilds.map(({ id }) => id), communityGuildId, log, warn })
    if (communityGuildId) await prepareCommunity(user.id)
    else warn('Without DISCORD_GUILD_ID, only the table commands work. The tools of the community are off.')
    feed?.start(config.pollMinutes)
    if (communityGuildId) {
      const own = { ...shared, botId: user.id }
      const everyRound = { Forums: tendForums, Issues: followIssues, Playtests: tendPlaytests, Tables: tendTables }
      const onAutopilot = { Release: heraldRelease, Board: keepBoard, Week: writeDigest, Ritual: callRitual }
      rounds = createRounds({
        // The repair comes first, so that the others find the doors open
        tasks: Object.entries({ Health: watchHealth, ...everyRound, ...(config.isAutopilot && onAutopilot) }).map(([name, task]) => [name, () => task(own)]),
        warn
      })
      rounds.start()
    }
    log('Listening. Ctrl+C stops it.')
  }
})

const shutdown = createShutdown({ parts: [() => feed?.stop(), () => rounds?.stop(), () => gateway.close()], state, warn, exit: (code) => process.exit(code) })
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

try {
  await gateway.connect()
} catch (error) {
  console.error('[Archivist] Could not connect:', error?.message ?? error)
  await shutdown(1)
}
