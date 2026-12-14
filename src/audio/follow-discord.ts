import { followDiscordStatus, leaveDiscord, useDiscordStore } from '../state/discord.store'
import { DiscordTap } from './DiscordTap'

/** The call hears the app only while the bot is in a channel. Call it once, with the app. */
export function followDiscord(): () => void {
  const apply = () => {
    const { status, discordStreamVolume, discordIncludeLiveVoice, discordMuteLocalTable } = useDiscordStore.getState()
    // While it reconnects, or while Discord mutes the bot, the table is heard again: silence everywhere would
    // look like a broken app
    if (status.state !== 'streaming') return DiscordTap.stop()
    void DiscordTap.start(
      { volume: discordStreamVolume, includesLiveVoice: discordIncludeLiveVoice, mutesTable: discordMuteLocalTable && !status.isMuted },
      window.api.sendDiscordFrame,
      (error) => {
        console.error('[Discord] could not encode the sound', error)
        useDiscordStore.setState({ hasEncoderFailed: true })
        leaveDiscord().catch((cause: unknown) => console.error('[Discord]', cause))
      }
    )
  }
  const unsubscribe = useDiscordStore.subscribe((now, before) => {
    const hasChanged = now.status.state !== before.status.state || now.status.isMuted !== before.status.isMuted ||
      (['discordStreamVolume', 'discordIncludeLiveVoice', 'discordMuteLocalTable'] as const).some((name) => now[name] !== before[name])
    if (hasChanged) apply()
  })
  const unfollow = followDiscordStatus()
  return () => {
    unfollow()
    unsubscribe()
    DiscordTap.stop()
  }
}
