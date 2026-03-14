import { ipcMain } from 'electron'
import { getDb } from '../../services/db/connection.js'
import { DatabaseError } from '../../services/db/open.js'
import type { DatabaseFailure } from '../../../src/shared/types/ipc.js'

export function registerDatabaseHandlers(): void {
  ipcMain.handle('database:check', (): DatabaseFailure | null => {
    try {
      getDb()
      return null
    } catch (error) {
      if (error instanceof DatabaseError) return error.failure
      throw error
    }
  })
}
