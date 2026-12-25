import { useEffect, useRef, useState } from 'react'
import { PiImageFill, PiPencilSimpleFill, PiStarFill, PiTrashFill, PiWaveformBold, PiXBold } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { assertEffectLength } from '../../audio/effect-limit'
import { levelVolume, measureAsset } from '../../audio/measure-loudness'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset } from '../../shared/types/investigation.types'
import type { AssetBatchPatch } from '../../shared/types/ipc'
import { saveAssetVolume, useAudioStore } from '../../state/audio.store'
import { useCollectionsStore } from '../../state/collections.store'
import BatchEditModal from './BatchEditModal'
import BatchRemoveModal from './BatchRemoveModal'
import { useAnalysisStore } from './analysis.store'
import { levelAssets, splitByEffectLength } from './batch'
import { isEffect, listNames } from '../../shared/sounds'
import './batch.css'

type BatchBarProps = {
  /** The selected sounds. The bar is only there with some. */
  assets: Asset[]
  /** How many of them the filters hide. */
  hidden: number
  tags: string[]
  onClear: () => void
  onRemoved: () => void
  /** A dialog is about to open. */
  onOpen: () => void
}

/** What a long action is doing, and then what it did. */
interface Note {
  text: string
  isError?: boolean
  isRunning?: boolean
}

export default function BatchBar({ assets, hidden, tags, onClear, onRemoved, onOpen }: BatchBarProps) {
  useLocale()
  const [modal, setModal] = useState<'edit' | 'remove' | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const stop = useRef<AbortController | null>(null)
  const isBusy = note?.isRunning === true
  const editButton = useRef<HTMLButtonElement>(null)
  const ids = assets.map(({ id }) => id)
  const isAllFavorite = assets.every(({ favorite }) => favorite === 1)

  // Leaving the list stops what was under way
  useEffect(() => () => stop.current?.abort(), [])

  // The button that stops the action leaves with it
  useEffect(() => {
    if (!isBusy && document.activeElement === document.body) editButton.current?.focus()
  }, [isBusy])

  const open = (next: typeof modal) => {
    onOpen()
    setModal(next)
  }

  const start = (): AbortSignal => {
    stop.current = new AbortController()
    return stop.current.signal
  }

  const change = async (to: number[], patch: AssetBatchPatch) => {
    const saved = await window.api.batchUpdateAssets(to, patch)
    for (const asset of saved) {
      useAudioStore.getState().updateAsset(asset.id, asset)
      // It loops or fires in another way now, on another bus
      if (patch.type) AssetPlayer.forget(asset.id)
    }
    if (patch.add_to_collection !== undefined || patch.remove_from_collection !== undefined) await useCollectionsStore.getState().load()
  }

  const apply = async ({ type, ...patch }: AssetBatchPatch) => {
    setModal(null)
    const signal = start()
    try {
      let leftOut: Asset[] = []
      let typed: number[] = []
      if (type) {
        let fit = assets
        if (isEffect(type)) {
          const onProgress = (done: number, total: number) => setNote({ text: t('library.batch.checking', { done: done + 1, total }), isRunning: true })
          ;({ fit, out: leftOut } = await splitByEffectLength(assets, assertEffectLength, { signal, onProgress }))
          if (signal.aborted) return setNote(null)
        }
        typed = fit.filter((asset) => asset.type !== type).map(({ id }) => id)
      }
      // At once when it can be, so that all of it is saved or none
      if (type && typed.length === ids.length) await change(ids, { ...patch, type })
      else {
        if (Object.keys(patch).length > 0) await change(ids, patch)
        if (type && typed.length > 0) await change(typed, { type })
      }
      const count = Object.keys(patch).length > 0 ? ids.length : typed.length
      setNote({
        text: [tn('library.batch.saved', count), leftOut.length > 0 && t('library.batch.leftOut', { names: listNames(leftOut.map(({ title }) => title), 5) })]
          .filter(Boolean).join(' ')
      })
    } catch (cause) {
      console.error('[Library]', cause)
      setNote({ text: t('library.batch.failed'), isError: true })
    }
  }

  const favorite = async () => {
    try {
      await change(ids, { favorite: isAllFavorite ? 0 : 1 })
      setNote(null)
    } catch (cause) {
      console.error('[Library]', cause)
      setNote({ text: t('library.batch.failed'), isError: true })
    }
  }

  const level = async () => {
    const signal = start()
    const { leveled, failed } = await levelAssets(assets, {
      current: (id) => useAudioStore.getState().assets.find((asset) => asset.id === id),
      measure: measureAsset,
      volumeFor: levelVolume,
      saveMeasures: async ({ id }, measures) => {
        await window.api.updateAsset(id, measures)
        useAudioStore.getState().updateAsset(id, measures)
      },
      saveVolume: async (asset, volume) => {
        AssetPlayer.setVolume(asset.id, volume)
        await saveAssetVolume(asset, volume)
      }
    }, { signal, onProgress: (done, total) => setNote({ text: t('library.batch.leveling', { done: done + 1, total }), isRunning: true }) })
    setNote({
      text: [tn('library.batch.leveled', leveled), failed.length > 0 && t('library.batch.notLeveled', { names: listNames(failed.map(({ title }) => title)) })]
        .filter(Boolean).join(' '),
      isError: failed.length > 0
    })
  }

  const findCovers = async () => {
    try {
      const count = await window.api.retryMissingCovers(ids)
      setNote({ text: count > 0 ? tn('library.batch.coversAsked', count) : t('library.batch.coversNone') })
    } catch (cause) {
      console.error('[Library]', cause)
      setNote({ text: t('library.batch.failed'), isError: true })
    }
  }

  const remove = async () => {
    await window.api.batchDeleteAssets(ids)
    for (const id of ids) {
      AssetPlayer.forget(id)
      useAnalysisStore.getState().cancel(id)
      useAudioStore.getState().removeAsset(id)
    }
    onRemoved()
  }

  return (
    <div className="batch-bar" role="region" aria-label={t('library.batch.bar')}>
      <p className="batch-count numeric">
        {tn('library.batch.selected', assets.length)} {hidden > 0 && <span className="hint">{t('library.batch.hidden', { count: hidden })}</span>}
      </p>
      <div className="batch-actions">
        <button ref={editButton} type="button" aria-disabled={isBusy} onClick={() => !isBusy && open('edit')}>
          <PiPencilSimpleFill aria-hidden="true" />
          {t('library.batch.edit')}
        </button>
        <button type="button" aria-disabled={isBusy} onClick={() => !isBusy && void favorite()}>
          <PiStarFill aria-hidden="true" />
          {t(isAllFavorite ? 'library.batch.unfavorite' : 'library.batch.favorite')}
        </button>
        <button type="button" aria-disabled={isBusy} onClick={() => !isBusy && void level()}>
          <PiWaveformBold aria-hidden="true" />
          {t('library.batch.level')}
        </button>
        <button type="button" aria-disabled={isBusy} onClick={() => !isBusy && void findCovers()}>
          <PiImageFill aria-hidden="true" />
          {t('library.batch.covers')}
        </button>
        <button type="button" className="is-quiet is-danger" aria-disabled={isBusy} onClick={() => !isBusy && open('remove')}>
          <PiTrashFill aria-hidden="true" />
          {t('library.batch.remove')}
        </button>
        <button type="button" className="is-quiet is-icon" aria-label={t('library.batch.clear')} title={t('library.batch.clear')} onClick={onClear}>
          <PiXBold aria-hidden="true" />
        </button>
      </div>
      {note && (
        <div className={`batch-note ${note.isError ? 'is-error' : ''}`}>
          <p role="status">{note.text}</p>
          {isBusy && <button type="button" onClick={() => stop.current?.abort()}>{t('library.batch.cancel')}</button>}
        </div>
      )}
      {modal === 'edit' && <BatchEditModal assets={assets} tags={tags} onApply={(patch) => void apply(patch)} onClose={() => setModal(null)} />}
      {modal === 'remove' && <BatchRemoveModal assets={assets} onConfirm={remove} onClose={() => setModal(null)} />}
    </div>
  )
}
