import type { ReactNode } from 'react'
import type { Asset } from '../../shared/types/investigation.types'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import { usePsychologicalStore } from '../../state/psychological.store'

/**
 * What the Liber does with the file of an effect. The dialogs belong to it: the files that
 * only serve the sounds of the app are not in its list, so the pages of effects care for them.
 */
export interface FileActions {
  onEdit: (asset: Asset) => void
  /** Deletes the sound, after a confirmation. `onRemoved` runs when the dialog is closed, to place the focus. */
  onRemove: (asset: Asset, onRemoved: () => void) => void
  /** Asks where the file is now. */
  onRelink: (asset: Asset) => Promise<void>
  /** One search at a time. */
  isRelinking: boolean
  /** What is being heard in the pages of effects. */
  stopPreviews: () => void
}

export interface EffectsPageProps {
  /** Where the page says its count, beside the tabs. */
  status: HTMLElement | null
  /** From the Liber, about the files of the effects. */
  notice: ReactNode
  fileActions: FileActions
}

/** Whether this file is not in the library and has one use alone: without it, nobody would find the file again. */
export function isLastUse(asset: Asset): boolean {
  if (asset.is_native_only === 0) return false
  const slots = useNativeSoundsStore.getState().configs.filter(({ custom_asset_id }) => custom_asset_id === asset.id)
  const { stingers, music } = usePsychologicalStore.getState()
  const pools = [...stingers, ...music].filter(({ asset_id }) => asset_id === asset.id)
  return slots.length + pools.length <= 1
}
