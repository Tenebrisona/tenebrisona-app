/** Joins the parts of the bot, and takes each event of Discord to the one that handles it. */
import { GatewayDispatchEvents, InteractionType } from 'discord-api-types/v10'
import { afflictions } from './afflictions.mjs'
import { announcements } from './announcements.mjs'
import { community, greetThread, welcomeMember } from './community.mjs'
import { curation } from './curation.mjs'
import { diagnose } from './diagnose.mjs'
import { chance, dice } from './dice.mjs'
import { madness } from './madness.mjs'
import { createResponder } from './messages.mjs'
import { playtest } from './playtest.mjs'
import { weighCandle } from './sealed-archive.mjs'
import { say } from './theme.mjs'
import { voices } from './voices.mjs'

const FEATURES = [community, dice, madness, afflictions, voices, diagnose, announcements, playtest, curation]

export const COMMANDS = FEATURES.flatMap(({ commands }) => commands)
const merge = (part) => Object.assign({}, ...FEATURES.map((feature) => feature[part]))
const onCommand = merge('onCommand')
const onComponent = merge('onComponent')
const onModal = merge('onModal')

/** True only the first time for each key: two quick clicks are two events. */
export function createOnce(max = 1000) {
  const keys = new Set()
  const once = (key) => {
    if (keys.has(key)) return false
    keys.add(key)
    if (keys.size > max) keys.delete(keys.values().next().value)
    return true
  }
  once.forget = (key) => void keys.delete(key)
  return once
}

const BROKEN = {
  en: 'Something in the archives broke, and this was not done. Try again in a moment.',
  pt: 'Algo nos arquivos quebrou, e isto não foi feito. Tente de novo daqui a pouco.'
}
const RETIRED = { en: 'This seal no longer opens anything.', pt: 'Este selo não abre mais nada.' }

const CHANGES_SERVER = new Set([
  GatewayDispatchEvents.ChannelCreate, GatewayDispatchEvents.ChannelUpdate, GatewayDispatchEvents.ChannelDelete,
  GatewayDispatchEvents.GuildRoleCreate, GatewayDispatchEvents.GuildRoleUpdate, GatewayDispatchEvents.GuildRoleDelete
])

/** `deps`: rest, directory, state, warn, and the bot's own id once it is known. */
export function createBot(deps) {
  const base = { fetch: globalThis.fetch, random: chance, now: Date.now, warn: console.warn, once: createOnce(), ...deps }

  async function handleInteraction(interaction) {
    const respond = createResponder(base.rest, interaction)
    const locale = interaction.locale ?? interaction.guild_locale ?? 'en-US'
    const { data, type } = interaction
    const [name, ...args] = (data?.custom_id ?? '').split(':')
    const options = Object.fromEntries((data?.options ?? []).map((option) => [option.name, option.value]))
    const handler = {
      [InteractionType.ApplicationCommand]: onCommand[data?.name],
      [InteractionType.MessageComponent]: onComponent[name],
      [InteractionType.ModalSubmit]: onModal[name]
    }[type]
    try {
      if (!handler) await respond.whisper(say(locale, RETIRED))
      else await handler({ ...base, interaction, args, options, locale, respond })
    } catch (error) {
      base.warn(`${data?.name ?? name} failed:`, error?.message ?? error)
      await respond.fail(say(locale, BROKEN)).catch(() => {})
    }
  }

  return {
    setId: (id) => void (base.botId = id),
    async dispatch({ t, d }) {
      if (CHANGES_SERVER.has(t)) return base.directory.forget(d.guild_id)
      switch (t) {
        case GatewayDispatchEvents.InteractionCreate: return handleInteraction(d)
        case GatewayDispatchEvents.ThreadCreate: return greetThread(d, base)
        case GatewayDispatchEvents.GuildMemberAdd: return welcomeMember(d, base)
        case GatewayDispatchEvents.MessageReactionAdd: return weighCandle(d, base)
      }
    }
  }
}
