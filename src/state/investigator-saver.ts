import { t } from '../shared/i18n'
import type { Investigator } from '../shared/types/investigation.types'

const RETRY_DELAYS_MS = [1000, 5000, 15000, 30000]

const notSaved = () => t('investigations.investigatorsNotSaved')

type SaverOptions = {
  save: (investigator: Investigator) => Promise<void>
  /** Null when everything is saved again. The message is called when shown, in the language of then. */
  onError: (message: (() => string) | null) => void
}

/**
 * Saves each change right away, in order. Only the newest version of an
 * investigator matters, so changes made during a save become a single one. What
 * fails stays here and is tried again; it is never dropped in silence.
 */
export function createInvestigatorSaver({ save, onError }: SaverOptions) {
  const unsaved = new Map<number, Investigator>()
  let inFlight: Promise<boolean> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let failures = 0

  const saveAll = async (): Promise<boolean> => {
    let gone: (() => string) | null = null
    while (unsaved.size > 0) {
      const [id, version] = unsaved.entries().next().value!
      try {
        await save(version)
      } catch (cause) {
        // It was removed during the save
        if (!unsaved.has(id)) continue
        console.error('[Investigators] could not save', cause)
        if (String(cause).includes('not found')) {
          unsaved.delete(id)
          gone = () => t('investigations.investigatorGone', { name: version.character_name })
          continue
        }
        const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)]
        failures++
        retryTimer = setTimeout(() => void flush(), delay)
        onError(notSaved)
        return false
      }
      if (unsaved.get(id) === version) unsaved.delete(id)
    }
    failures = 0
    onError(gone)
    return true
  }

  /** Resolves to false if something could not be saved. */
  const flush = (): Promise<boolean> => {
    if (inFlight) return inFlight
    if (retryTimer !== null) clearTimeout(retryTimer)
    retryTimer = null
    if (unsaved.size === 0) return Promise.resolve(true)
    inFlight = saveAll().finally(() => {
      inFlight = null
    })
    return inFlight
  }

  return {
    push(investigator: Investigator): void {
      unsaved.set(investigator.id, investigator)
      void flush()
    },
    /** After an investigator is deleted. */
    forget(id: number): void {
      unsaved.delete(id)
    },
    flush
  }
}
