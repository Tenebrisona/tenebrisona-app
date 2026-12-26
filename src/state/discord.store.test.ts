import { beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { DiscordStatus } from '../shared/types/discord.types'
import { followDiscordStatus, joinDiscord, loadDiscord, saveDiscordSettings, useDiscordStore } from './discord.store'

const status = (change: Partial<DiscordStatus> = {}): DiscordStatus => ({ ...useDiscordStore.getInitialState().status, hasToken: true, ...change })
const CURRENT = { guildId: '1', channelId: '10', channelName: 'Mesa' }
let push: (status: DiscordStatus) => void
const api = {
  getDiscordStatus: vi.fn(async () => status()),
  getSettings: vi.fn(async () => ({ ...DEFAULT_SETTINGS, discordStreamVolume: 0.4, discordMuteLocalTable: true, discordLastChannelId: '9' })),
  updateSettings: vi.fn(async () => {}),
  joinDiscordChannel: vi.fn(async () => status({ state: 'joining', current: CURRENT })),
  onDiscordStatus: (listener: typeof push) => {
    push = listener
    return () => {}
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('window', { api })
  useDiscordStore.setState(useDiscordStore.getInitialState(), true)
})

it('starts with what is saved and with what the main process says', async () => {
  await loadDiscord()
  expect(useDiscordStore.getState()).toMatchObject({ discordStreamVolume: 0.4, discordMuteLocalTable: true, discordIncludeLiveVoice: false, status: { hasToken: true } })
})

it('keeps the defaults when it cannot read', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getSettings.mockRejectedValueOnce(new Error('closed'))
  await loadDiscord()
  expect(useDiscordStore.getState().discordStreamVolume).toBe(1)
})

it('follows the bot, and its channel only once it is heard there', async () => {
  followDiscordStatus()
  await vi.waitFor(() => expect(useDiscordStore.getState().discordLastChannelId).toBe('9'))
  await joinDiscord('1', '10')
  expect(useDiscordStore.getState()).toMatchObject({ discordLastChannelId: '9', status: { state: 'joining' } })
  push(status({ state: 'streaming', current: CURRENT }))
  expect(useDiscordStore.getState()).toMatchObject({ discordLastGuildId: '1', discordLastChannelId: '10' })
})

it('uses a choice that could not be saved, and tells', async () => {
  api.updateSettings.mockRejectedValueOnce(new Error('disk full'))
  await expect(saveDiscordSettings({ discordIncludeLiveVoice: true })).rejects.toThrow('disk full')
  expect(useDiscordStore.getState().discordIncludeLiveVoice).toBe(true)
})

it('forgets a failure of the encoder at the next try', async () => {
  useDiscordStore.setState({ hasEncoderFailed: true })
  await joinDiscord('1', '10')
  expect(useDiscordStore.getState().hasEncoderFailed).toBe(false)
})
