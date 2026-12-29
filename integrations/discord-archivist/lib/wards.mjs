/** Two rules of AutoMod, which Discord itself applies, also while the bot is away. It never changes a rule that exists. */
import { AutoModerationActionType, AutoModerationRuleEventType, AutoModerationRuleTriggerType, Routes } from 'discord-api-types/v10'
import { findByName, STEWARD_ROLES } from './guild.mjs'

const MENTIONS = 6

export async function raiseWards({ rest, directory, communityGuildId: guildId, log = console.log }) {
  const [rules, { channels, roles }] = await Promise.all([rest.get(Routes.guildAutoModerationRules(guildId)), directory.read(guildId)])
  const logs = findByName(channels, 'server-logs')
  const wanted = [
    { name: 'Archivist · Spam', trigger_type: AutoModerationRuleTriggerType.Spam },
    { name: 'Archivist · Mentions', trigger_type: AutoModerationRuleTriggerType.MentionSpam, trigger_metadata: { mention_total_limit: MENTIONS } }
  ]
  // Discord takes one rule of each of these types
  for (const rule of wanted.filter(({ trigger_type: type }) => !rules.some((item) => item.trigger_type === type))) {
    await rest.post(Routes.guildAutoModerationRules(guildId), {
      body: {
        ...rule, event_type: AutoModerationRuleEventType.MessageSend, enabled: true,
        actions: [{ type: AutoModerationActionType.BlockMessage }, ...(logs ? [{ type: AutoModerationActionType.SendAlertMessage, metadata: { channel_id: logs.id } }] : [])],
        exempt_roles: STEWARD_ROLES.map((name) => findByName(roles, name)?.id).filter(Boolean)
      }
    })
    log(`AutoMod: "${rule.name}" is on.`)
  }
}
