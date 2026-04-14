import type { ExportFormat } from '../../shared/types/ipc'
import { useSessionLogStore } from '../investigations/session-log.store'

export interface ExportNotice {
  kind: 'success' | 'incomplete' | 'error'
  text: string
}

/** Saves everything, whatever the filter shows. Null when the Keeper gives up choosing a file. */
export async function exportTimeline(investigationId: number, format: ExportFormat): Promise<ExportNotice | null> {
  try {
    const isComplete = await useSessionLogStore.getState().flush()
    const path = await window.api.exportSession(investigationId, format)
    if (!path) return null
    return isComplete
      ? { kind: 'success', text: `Linha do tempo salva em ${path}` }
      : {
          kind: 'incomplete',
          text: `Salva em ${path}, mas sem os últimos eventos, que ainda não chegaram ao banco de dados. Exporte de novo daqui a pouco.`
        }
  } catch (cause) {
    console.error('[Timeline]', cause)
    return { kind: 'error', text: 'Não foi possível exportar. Confira se a pasta aceita gravação e tente de novo.' }
  }
}
