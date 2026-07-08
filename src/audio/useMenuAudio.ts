import { useEffect } from 'react'
import { MenuMusic } from './MenuMusic'
import { attachUiSounds } from './UiSounds'
import { useMenuStore } from '../state/menu.store'

export interface MenuAudioOptions {
  /** If this screen has music. The settings still decide. */
  isWanted: boolean
  /** In Ao Vivo nothing of the menu is heard. */
  isLive: boolean
}

/** Follows the settings outside React, so a drag of the volume renders nothing. Returns how to stop following. */
export function connectMenuAudio({ isWanted, isLive }: MenuAudioOptions): () => void {
  let detach: (() => void) | null = null
  const apply = ({ isLoaded, menuMusicEnabled, menuMusicVolume, uiSoundsEnabled }: ReturnType<typeof useMenuStore.getState>) => {
    MenuMusic.setVolume(menuMusicVolume)
    MenuMusic.setWanted(isWanted && !isLive && isLoaded && menuMusicEnabled)
    const hasUiSounds = !isLive && isLoaded && uiSoundsEnabled
    if (hasUiSounds) detach ??= attachUiSounds(document)
    else {
      detach?.()
      detach = null
    }
  }
  apply(useMenuStore.getState())
  const unsubscribe = useMenuStore.subscribe(apply)
  return () => {
    unsubscribe()
    detach?.()
  }
}

/** The music and the clicks of the menu. For the root of the app, once. */
export function useMenuAudio({ isWanted, isLive }: MenuAudioOptions): void {
  useEffect(() => connectMenuAudio({ isWanted, isLive }), [isWanted, isLive])
  useEffect(() => () => MenuMusic.setWanted(false), [])
}
