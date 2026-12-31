import { ipcMain } from 'electron'
import { getDb } from '../../services/db/connection.js'
import { DatabaseError } from '../../services/db/open.js'
import { backUpOnOpen } from './backup.ipc.js'
import { resumeDiscord } from './discord.ipc.js'
import { resumeVttBridge } from './vtt.ipc.js'
import type { DatabaseFailure } from '../../../src/shared/types/ipc.js'

export function registerDatabaseHandlers(): void {
  ipcMain.handle('database:check', (): DatabaseFailure | null => {
    try {
      getDb()
      backUpOnOpen()
      // The first moment when the settings can be read
      void resumeVttBridge()
      void resumeDiscord()
      return null
    } catch (error) {
      if (error instanceof DatabaseError) return error.failure
      throw error
    }
  })
}
