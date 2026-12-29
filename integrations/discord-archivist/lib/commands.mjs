/**
 * Which commands go to the whole world, and which only exist in the community server. Anyone may add the bot to
 * another server or to their own account, so whatever is not in `TABLE_COMMANDS` stays at home.
 */
import { ApplicationIntegrationType, InteractionContextType, Routes } from 'discord-api-types/v10'
import { afflictions } from './afflictions.mjs'
import { announcements } from './announcements.mjs'
import { bridge } from './bridge.mjs'
import { care } from './care.mjs'
import { community } from './community.mjs'
import { curation } from './curation.mjs'
import { desk } from './desk.mjs'
import { diagnose } from './diagnose.mjs'
import { dice } from './dice.mjs'
import { health } from './health.mjs'
import { madness } from './madness.mjs'
import { playtest } from './playtest.mjs'
import { tables } from './tables.mjs'
import { voices } from './voices.mjs'

export const FEATURES = [community, dice, madness, afflictions, voices, diagnose, announcements, playtest, curation, care, bridge, health, tables, desk]
const COMMANDS = FEATURES.flatMap(({ commands }) => commands)

const TABLE_COMMANDS = new Set(['download', 'manual', 'diagnose', 'voice-recipe', 'roll', 'bout', 'sanity', 'phobia', 'mania'])
/** The buttons and menus of those commands. */
const TABLE_COMPONENTS = new Set(['roll_push', 'diagnose'])

export const isForEveryone = (name) => TABLE_COMMANDS.has(name) || TABLE_COMPONENTS.has(name)

export const GLOBAL_COMMANDS = COMMANDS.filter(({ name }) => TABLE_COMMANDS.has(name)).map((command) => ({
  ...command,
  integration_types: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
  contexts: [InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel]
}))
export const COMMUNITY_COMMANDS = COMMANDS.filter(({ name }) => !TABLE_COMMANDS.has(name))

/**
 * Each list replaces the one Discord had, and that is what clears the leftovers: older versions put every command
 * in every server, and they would show up twice beside the global ones.
 */
export async function syncCommands({ rest, applicationId, guildIds, communityGuildId, log, warn }) {
  const put = async (what, route, body, hint = '') => {
    try {
      await rest.put(route, { body })
      if (body.length) log(`${body.length} commands ${what}.`)
    } catch (error) {
      warn(`Could not register the commands ${what}: ${error.message}${hint}`)
    }
  }
  await put('for every server and account', Routes.applicationCommands(applicationId), GLOBAL_COMMANDS,
    '\nIn the Developer Portal, in Installation, both User Install and Guild Install must be on.')
  if (communityGuildId) await put('in the community server', Routes.applicationGuildCommands(applicationId, communityGuildId), COMMUNITY_COMMANDS)
  for (const guildId of guildIds.filter((id) => id !== communityGuildId)) {
    await put(`in the server ${guildId}`, Routes.applicationGuildCommands(applicationId, guildId), [])
  }
}
