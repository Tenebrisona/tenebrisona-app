import { t } from './i18n/index.js'

/** What the session says when a sound does not play because its file is gone. */
export function missingFileMessage(title: string): string {
  // Short: in Ao Vivo the notices share a small panel
  return t('library.missingFile', { title })
}
