import { AssetPlayer } from '../../audio/AssetPlayer'
import { useMythosStore } from '../../state/mythos.store'

/** What "Parar tudo" does, from the button or from the virtual tabletop. */
export function stopEverything(): void {
  AssetPlayer.stopAll()
  useMythosStore.getState().dispatch({ type: 'push_ended', result: null })
}
