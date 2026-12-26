import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../db/migrations/index.js'

const { connection, system } = vi.hoisted(() => ({ connection: {} as { db: Database.Database }, system: { canEncrypt: true, isBroken: false } }))
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => system.canEncrypt,
    encryptString: (text: string) => Buffer.from(text).reverse(),
    decryptString: (bytes: Buffer) => {
      if (system.isBroken) throw new Error('another user')
      return Buffer.from(bytes).reverse().toString()
    }
  }
}))
vi.mock('../db/connection.js', () => ({ getDb: () => connection.db }))
const { readDiscordToken, writeDiscordToken } = await import('./discord-token.js')

const TOKEN = 'MTIzNDU2Nzg5MDEyMzQ1Njc4.GabcDE.a-pretend-token-that-opens-nothing'
const stored = () => connection.db.prepare("SELECT value FROM settings WHERE key = 'discord_bot_token'").pluck().get() as string

beforeEach(() => {
  Object.assign(system, { canEncrypt: true, isBroken: false })
  connection.db = new Database(':memory:')
  runMigrations(connection.db)
})

it('keeps the token encrypted by the system', () => {
  expect(readDiscordToken()).toBeNull()
  writeDiscordToken(TOKEN)
  expect(stored()).toMatch(/^safe:/)
  expect(stored()).not.toContain(TOKEN)
  expect(readDiscordToken()).toBe(TOKEN)
})

it('leaves nothing of it when it is removed', () => {
  writeDiscordToken(TOKEN)
  writeDiscordToken(null)
  expect(stored()).toBe('')
  expect(readDiscordToken()).toBeNull()
})

it('has no token when the database came from another computer', () => {
  writeDiscordToken(TOKEN)
  system.isBroken = true
  expect(readDiscordToken()).toBeNull()
})

it.each(['', 'secret', `Bot ${TOKEN}`, `${TOKEN}\n`, `${TOKEN}${'x'.repeat(200)}`])('refuses what cannot be a token, without repeating it (%#)', (token) => {
  expect(() => writeDiscordToken(token)).toThrow(/^token does not look like the token of a bot$/)
  expect(readDiscordToken()).toBeNull()
})
