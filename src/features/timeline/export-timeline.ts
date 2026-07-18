import type { ExportFormat } from '../../shared/types/ipc'
import { useSessionLogStore } from '../investigations/session-log.store'
import { t } from '../../shared/i18n'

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
      ? { kind: 'success', text: t('timeline.saved', { path }) }
      : {
          kind: 'incomplete',
          text: t('timeline.savedIncomplete', { path })
        }
  } catch (cause) {
    console.error('[Timeline]', cause)
    return { kind: 'error', text: t('timeline.exportFailed') }
  }
}
