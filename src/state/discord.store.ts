import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { AppSettings } from '../shared/types/settings.types'
import type { DiscordStatus } from '../shared/types/discord.types'

const NAMES = [
  'discordStreamVolume', 'discordIncludeLiveVoice', 'discordMuteLocalTable', 'discordAutoConnect', 'discordLastGuildId', 'discordLastChannelId'
] as const
export type DiscordSettings = Pick<AppSettings, (typeof NAMES)[number]>

const pick = (settings: AppSettings) =>
  Object.fromEntries(NAMES.map((name) => [name, settings[name]])) as unknown as DiscordSettings

interface DiscordState extends DiscordSettings {
  status: DiscordStatus
  /** This computer could not make the packets: the bot left the channel. */
  hasEncoderFailed: boolean
}

/** The bot of Discord, as the main process tells it, and how it sounds. */
export const useDiscordStore = create<DiscordState>(() => ({
  ...pick(DEFAULT_SETTINGS),
  status: { state: 'off', error: null, hasToken: false, bot: null, guilds: [], current: null, isMuted: false, isInterrupted: false, pingMs: null },
  hasEncoderFailed: false
}))

const receive = (status: DiscordStatus) => {
  const { current } = status
  useDiscordStore.setState({
    status,
    // The main process saved it. The choice of the screen follows the bot, also when somebody drags it to another channel
    ...(status.state === 'streaming' && current && { discordLastGuildId: current.guildId, discordLastChannelId: current.channelId })
  })
}

/** Never rejects: without the settings, the defaults stay. */
export async function loadDiscord(): Promise<void> {
  try {
    const [status, settings] = await Promise.all([window.api.getDiscordStatus(), window.api.getSettings()])
    useDiscordStore.setState(pick(settings))
    receive(status)
  } catch (error) {
    console.error('Could not read the bot of Discord', error)
  }
}

/** It is heard at once, and stays in use even if it cannot be saved: then it rejects. */
export async function saveDiscordSettings(change: Partial<DiscordSettings>): Promise<void> {
  useDiscordStore.setState(change)
  await window.api.updateSettings(change)
}

export async function saveDiscordToken(token: string | null): Promise<void> {
  receive(await window.api.setDiscordToken(token))
}
export async function connectDiscord(): Promise<void> {
  receive(await window.api.connectDiscordBot())
}
export async function disconnectDiscord(): Promise<void> {
  receive(await window.api.disconnectDiscordBot())
}
export async function joinDiscord(guildId: string, channelId: string): Promise<void> {
  useDiscordStore.setState({ hasEncoderFailed: false })
  receive(await window.api.joinDiscordChannel(guildId, channelId))
}
export async function leaveDiscord(): Promise<void> {
  receive(await window.api.leaveDiscordChannel())
}

/** Call it once, with the app. */
export function followDiscordStatus(): () => void {
  void loadDiscord()
  return window.api.onDiscordStatus(receive)
}
