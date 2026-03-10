import { expect, it } from 'vitest'
import { formatSqliteDate, parseSqliteDate } from './sqlite-date'

it('reads the SQLite timestamp as UTC', () => {
  expect(parseSqliteDate('2026-12-23 00:54:05').toISOString()).toBe('2026-12-23T00:54:05.000Z')
})

it('shows the local time, including when the day changes', () => {
  const text = formatSqliteDate('2026-12-23 00:54:05', 'America/Sao_Paulo')
  expect(text).toContain('22 de dez. de 2026')
  expect(text).toContain('21:54')
})
