import { isBotTokenShape } from '../../../src/shared/types/discord.types.js'
import { readSecret, writeSecret } from '../secret-setting.js'

const SETTING = 'discord_bot_token'

/** Only for the connection with Discord. */
export const readDiscordToken = (): string | null => readSecret(SETTING)

/** Null removes it. */
export function writeDiscordToken(token: string | null): void {
  // The error never has the token in it
  if (token !== null && !isBotTokenShape(token)) throw new TypeError('token does not look like the token of a bot')
  writeSecret(SETTING, token)
}
