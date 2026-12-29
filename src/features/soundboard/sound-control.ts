import { AssetPlayer } from '../../audio/AssetPlayer'
import { EffectTooLongError } from '../../audio/effect-limit'
import { missingFileMessage } from '../../shared/missing-file'
import { t } from '../../shared/i18n'
import { currentVolume, saveAssetVolume, useAudioStore } from '../../state/audio.store'
import type { Asset, SessionEventType } from '../../shared/types/investigation.types'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { useScenePlayer } from './scene-player'

/** The timeline keeps the time of the click: a loop takes longer to load than an effect fired after it. */
function log(type: SessionEventType, { id, title }: Asset, askedAt: Date): void {
  const { activeInvestigation } = useInvestigationStore.getState()
  if (activeInvestigation) useSessionLogStore.getState().addEntry(activeInvestigation.id, type, { assetId: id, title }, askedAt)
}

/** Starts a loop, or cuts the one that is on. Rejects when it cannot be played. */
export async function toggleLoop(asset: Asset): Promise<void> {
  if (AssetPlayer.getPlayingIds().has(asset.id)) return AssetPlayer.cutLoop(asset.id)
  const askedAt = new Date()
  if (await AssetPlayer.startLoop(asset)) log('track_played', asset, askedAt)
}

/** Rejects when it cannot be played. */
export async function fireEffect(asset: Asset): Promise<void> {
  const askedAt = new Date()
  if (await AssetPlayer.fire(asset)) log('sfx_fired', asset, askedAt)
}

/** Rejects when it could not be saved, and then the volume is the one from before. */
export async function changeSoundVolume(asset: Asset, volume: number): Promise<void> {
  AssetPlayer.setVolume(asset.id, volume)
  try {
    await saveAssetVolume(asset, volume)
  } catch (cause) {
    AssetPlayer.setVolume(asset.id, currentVolume(asset))
    throw cause
  }
}

/** The files tell whether it is gone; `otherwise` is for one that is still there. */
export async function whyUnreadable(asset: Asset, cause: unknown, otherwise = t('sounds.playFailed', { title: asset.title })): Promise<string> {
  if (cause instanceof EffectTooLongError) return t('sounds.effectTooLong', { title: asset.title })
  await useAudioStore.getState().checkFiles()
  const isMissing = useAudioStore.getState().assets.some(({ id, missing_flag }) => id === asset.id && missing_flag === 1)
  return isMissing ? missingFileMessage(asset.title) : otherwise
}

/** For who is not looking at the soundboard, as the virtual tabletop: what goes wrong is told where the scenes tell it. */
export function fromAfar(asset: Asset, play: Promise<void>, otherwise?: string): void {
  const investigationId = useInvestigationStore.getState().activeInvestigation?.id
  play.catch(async (cause: unknown) => {
    console.error('[Soundboard]', cause)
    const text = await whyUnreadable(asset, cause, otherwise)
    if (investigationId !== undefined) useScenePlayer.setState({ error: { investigationId, text: () => text } })
  })
}
