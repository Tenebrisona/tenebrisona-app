/** SQLite's `datetime('now')` is UTC but has no time zone mark, so `new Date()` would read it as local time. */
export function parseSqliteDate(value: string): Date {
  return new Date(`${value.replace(' ', 'T')}Z`)
}

/** Date and time in pt-BR, in the computer's time zone unless another one is given. */
export function formatSqliteDate(value: string, timeZone?: string): string {
  return parseSqliteDate(value).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short', timeZone })
}
