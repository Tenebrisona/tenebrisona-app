import { app, clipboard, ipcMain } from 'electron'
import { PermissionFlagsBits } from 'discord-api-types/v10'
import { openGateway, testApi } from '../../services/discord/discord-gateway.js'
import { readDiscordToken, writeDiscordToken } from '../../services/discord/discord-token.js'
import { createDiscordVoice } from '../../services/discord/discord-voice.service.js'
import { openVoiceLink } from '../../services/discord/voice-link.js'
import { createRateLimiter } from '../../services/network-guards.js'
import { requestWithoutRedirect } from '../../services/web-request.js'
import { DISCORD_TOKEN_MAX_LENGTH, isSnowflake, OPUS_PACKET_MAX_BYTES } from '../../../src/shared/types/discord.types.js'
import type { DiscordStatus } from '../../../src/shared/types/discord.types.js'
import { broadcast } from '../broadcast.js'
import { readSettings, saveSettings } from './settings.ipc.js'
import { asText } from './validate.js'

const AVATAR_MAX_BYTES = 200_000
const AVATAR_TIMEOUT_MS = 8000
/** How long the app waits for Discord to know that the bot left, before it closes. */
const GOODBYE_MS = 1500
/** Twice what the sound needs. */
const MOST_FRAMES_PER_SECOND = 100

async function loadAvatar(userId: string, hash: string): Promise<string | null> {
  if (testApi() || !isSnowflake(userId) || !/^\w{1,100}$/.test(hash)) return null
  const response = await requestWithoutRedirect(`https://cdn.discordapp.com/avatars/${userId}/${hash}.png?size=64`, {
    headers: {}, signal: AbortSignal.timeout(AVATAR_TIMEOUT_MS)
  })
  if (response.status !== 200 || Number(response.headers.get('content-length')) > AVATAR_MAX_BYTES) return null
  const bytes = Buffer.from(await response.arrayBuffer())
  return bytes.length > AVATAR_MAX_BYTES ? null : `data:image/png;base64,${bytes.toString('base64')}`
}

const discord = createDiscordVoice({
  openGateway,
  openVoiceLink,
  loadAvatar,
  readToken: readDiscordToken,
  writeToken: writeDiscordToken,
  onStatus: (status) => broadcast('discord:status', status),
  onJoined: (discordLastGuildId, discordLastChannelId) => {
    try {
      saveSettings({ discordLastGuildId, discordLastChannelId })
    } catch (error) {
      console.error('[Discord] could not save the last channel', error)
    }
  }
})

function asSnowflake(value: unknown, name: string): string {
  if (!isSnowflake(value)) throw new TypeError(`${name} must be an id of Discord`)
  return value
}

/** Null for anything that is not a packet of Opus: there is nobody to tell. */
export function readFrame(value: unknown): Buffer | null {
  if (!(value instanceof Uint8Array) || value.byteLength === 0 || value.byteLength > OPUS_PACKET_MAX_BYTES) return null
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
}

const afterwards = async (doing: Promise<void> | void): Promise<DiscordStatus> => {
  await doing
  return discord.status()
}

let hasResumed = false
/** Only when the Keeper asked for it in the settings. Call it once the database is known to be open. */
export async function resumeDiscord(): Promise<void> {
  if (hasResumed) return
  hasResumed = true
  const { discordAutoConnect, discordLastGuildId, discordLastChannelId } = readSettings()
  if (!discordAutoConnect || readDiscordToken() === null) return
  if (discordLastGuildId && discordLastChannelId) await discord.join(discordLastGuildId, discordLastChannelId)
  else await discord.connect()
}

/** The bot leaves the call before the app closes, or it would stay there, silent, until Discord noticed. */
function leaveBeforeQuit(): void {
  let hasLeft = false
  // Not `before-quit`: the Keeper may still give up on closing there, when something is not saved
  app.on('will-quit', (event) => {
    if (hasLeft || discord.isOff()) return
    hasLeft = true
    event.preventDefault()
    const late = new Promise((resolve) => setTimeout(resolve, GOODBYE_MS))
    void Promise.race([discord.disconnect().catch(() => {}), late]).then(() => app.quit())
  })
}

export function registerDiscordHandlers(): void {
  leaveBeforeQuit()

  ipcMain.handle('discord:getStatus', () => discord.status())
  ipcMain.handle('discord:setToken', (_event, value: unknown) =>
    afterwards(discord.setToken(value === null ? null : asText(value, 'token', DISCORD_TOKEN_MAX_LENGTH))))
  ipcMain.handle('discord:connectBot', () => afterwards(discord.connect()))
  ipcMain.handle('discord:disconnectBot', () => afterwards(discord.disconnect()))
  ipcMain.handle('discord:joinChannel', (_event, guildId: unknown, channelId: unknown) =>
    afterwards(discord.join(asSnowflake(guildId, 'guildId'), asSnowflake(channelId, 'channelId'))))
  ipcMain.handle('discord:leaveChannel', () => afterwards(discord.leave()))
  ipcMain.handle('discord:copyInviteUrl', () => {
    const id = discord.applicationId()
    if (id === null) return null
    const permissions = PermissionFlagsBits.Connect | PermissionFlagsBits.Speak
    const url = `https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: id, scope: 'bot', permissions: String(permissions) })}`
    clipboard.writeText(url)
    return url
  })

  const mayPass = createRateLimiter(MOST_FRAMES_PER_SECOND)
  ipcMain.on('discord:opusFrame', (_event, value: unknown) => {
    const frame = readFrame(value)
    if (frame && mayPass()) discord.addFrame(frame)
  })
}
