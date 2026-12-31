import { assertEffectLength, EffectTooLongError } from '../../audio/effect-limit'
import { t } from '../../shared/i18n'
import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { AssetType } from '../../shared/types/investigation.types'
import { useAudioStore } from '../../state/audio.store'

export const ACCEPT = Object.keys(AUDIO_MIME_TYPES).join(',')

/** The reason, for the screen, why a file was not imported. */
export class ImportError extends Error {}

async function assertFits(file: File): Promise<void> {
  const url = URL.createObjectURL(file)
  try {
    await assertEffectLength(url)
  } catch (error) {
    throw new ImportError(error instanceof EffectTooLongError
      ? t('nativeSounds.fileTooLong', { name: file.name })
      : t('nativeSounds.fileNotAudio', { name: file.name }))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Brings a file for the sounds of the app alone, unless it is already in the library, and returns its id. The original
 * is not changed. A music has no limit of length: it is not decoded into memory.
 */
export async function importFile(type: AssetType, file: File): Promise<number> {
  const extension = /\.[^.]+$/.exec(file.name)?.[0].toLowerCase() ?? ''
  if (!Object.hasOwn(AUDIO_MIME_TYPES, extension)) throw new ImportError(t('nativeSounds.fileType', { types: ACCEPT.replaceAll(',', ', ') }))
  if (type !== 'music') await assertFits(file)
  const { asset, isNew } = await window.api.importAsset({
    title: file.name.replace(/\.[^.]+$/, ''),
    type,
    file_path: window.api.getPathForFile(file),
    native_only: true
  })
  const { addAsset, updateAsset } = useAudioStore.getState()
  if (isNew) addAsset(asset)
  // It may have been missing, and be back
  else updateAsset(asset.id, { file_path: asset.file_path, file_size: asset.file_size, missing_flag: asset.missing_flag, is_native_only: asset.is_native_only })
  return asset.id
}
