import { t } from '../../shared/i18n'
import type { AssetType } from '../../shared/types/investigation.types'
import { isEffect, typeLabel } from '../../shared/sounds'

/** 'auto' lets the app tell what each file is. */
export type ImportType = AssetType | 'auto'

export const importTypeLabel = (type: ImportType): string => (type === 'auto' ? t('library.import.auto') : typeLabel(type))

export const dropLabel = (type: ImportType): string => (type === 'auto' ? t('library.import.dropAuto') : t('library.dropAs', { type: typeLabel(type) }))

/** Effects and voices have to fit in the memory. */
export const isShortOnly = (type: ImportType): boolean => type !== 'auto' && isEffect(type)
