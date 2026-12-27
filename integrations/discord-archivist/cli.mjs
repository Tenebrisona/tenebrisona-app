#!/usr/bin/env node
/**
 * One-shot tasks of the Archivist, for GitHub Actions and for a terminal. It uses only REST, and never opens a WebSocket.
 *
 *   node integrations/discord-archivist/cli.mjs announce-release --tag v0.2.0 [--dry-run]
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { REST } from '@discordjs/rest'
import { createDirectory } from './lib/guild.mjs'
import { announceRelease, buildRelease } from './lib/releases.mjs'

const USAGE = 'Use: cli.mjs announce-release --tag v0.2.0 [--dry-run]'
const root = join(import.meta.dirname, '..', '..')

export async function run(argv, env, { rest, log = console.log } = {}) {
  const { positionals: [command], values } = parseArgs({
    args: argv, allowPositionals: true, options: { tag: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } }
  })
  if (command !== 'announce-release' || !values.tag) throw new Error(USAGE)
  const [english, portuguese] = await Promise.all(['CHANGELOG.md', 'CHANGELOG.pt-BR.md'].map((path) => readFile(join(root, path), 'utf8')))
  const changelogs = { english, portuguese }

  if (values['dry-run']) {
    log(JSON.stringify(buildRelease(values.tag, changelogs), null, 2))
    return
  }
  const { DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: guildId } = env
  if (!token || !guildId) throw new Error('DISCORD_BOT_TOKEN and DISCORD_GUILD_ID are missing (docs/devops.md)')
  const client = rest ?? new REST({ version: '10', timeout: 15_000, retries: 2 }).setToken(token)
  await announceRelease({ rest: client, directory: createDirectory(client), guildId, tag: values.tag, changelogs, log })
}

if (import.meta.main) {
  try {
    await run(process.argv.slice(2), process.env)
  } catch (error) {
    // Only the message: the error of a request can carry more than it should
    console.error(`::error::${error.message}`)
    process.exitCode = 1
  }
}
