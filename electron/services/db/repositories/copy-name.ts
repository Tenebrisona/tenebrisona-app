import { t } from '../../../../src/shared/i18n/index.js'
import { TITLE_MAX_LENGTH } from '../../../../src/shared/types/investigation.types.js'

/** "Porão (cópia)", in the language of the app. A long name is cut, so that the copy can be saved again. */
export function copyName(name: string): string {
  const extra = t('common.copyOf', { name: '' }).length
  return t('common.copyOf', { name: name.slice(0, TITLE_MAX_LENGTH - extra).trimEnd() })
}
