import { getDb } from '../connection.js'

export const SettingsRepo = {
  get(key: string): string | undefined {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined
    return row?.value
  },

  /** Saves every pair of key and value, or none. */
  setAll(entries: [key: string, value: string][]): void {
    const db = getDb()
    const save = db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
    db.transaction(() => {
      for (const [key, value] of entries) save.run(key, value)
    })()
  }
}
