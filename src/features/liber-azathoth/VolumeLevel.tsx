import { useEffect, useRef, useState } from 'react'
import { levelVolume, measureAsset } from '../../audio/measure-loudness'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Trim } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import type { Levelled } from './card-draft'

/** A level holds for the cut that was measured. */
export type Measured = Levelled & Trim

const percent = (volume: number) => `${Math.round(volume * 100)}%`

type VolumeLevelProps = {
  /** The draft, with its cut. */
  draft: Asset
  savedVolume: number
  measured: Measured | null
  onMeasured: (measured: Measured) => void
}

/** Brings the sound to the loudness of the others. Only the volume changes, when the editor is saved. */
export default function VolumeLevel({ draft, savedVolume, measured, onMeasured }: VolumeLevelProps) {
  useLocale()
  const [status, setStatus] = useState<'idle' | 'measuring' | 'failed'>('idle')
  const isMeasuring = useRef(false)
  /** The one of the last render: the draft may change while it is measured. Null after the editor closes. */
  const tell = useRef<typeof onMeasured | null>(null)
  useEffect(() => {
    tell.current = onMeasured
    return () => {
      tell.current = null
    }
  }, [onMeasured])
  const current = measured && measured.start_ms === draft.start_ms && measured.end_ms === draft.end_ms ? measured : null

  const level = async () => {
    if (isMeasuring.current) return
    isMeasuring.current = true
    setStatus('measuring')
    try {
      const measures = await measureAsset(draft)
      const volume = levelVolume(measures)
      if (volume === null) return setStatus('failed')
      tell.current?.({ volume, measures, start_ms: draft.start_ms, end_ms: draft.end_ms })
      setStatus('idle')
    } catch (cause) {
      console.error('[Library]', cause)
      setStatus('failed')
    } finally {
      isMeasuring.current = false
    }
  }

  return (
    <div className="editor-level">
      <span className="numeric">{t('editor.card.volume', { volume: percent(current?.volume ?? savedVolume) })}</span>
      <button type="button" aria-disabled={status === 'measuring'} onClick={() => void level()}>
        {t(status === 'measuring' ? 'editor.card.levelling' : 'editor.card.level')}
      </button>
      {status === 'failed' && <p className="message is-error" role="alert">{t('editor.card.levelFailed')}</p>}
      {current && (
        <p className="hint" role="status">
          {current.volume !== savedVolume && `${t('editor.card.levelled', { from: percent(savedVolume), to: percent(current.volume) })} `}
          {/* The volume only goes down: at the top, the sound is still quieter than the others */}
          {current.volume >= 1 ? t('editor.card.levelQuiet') : current.volume === savedVolume && t('editor.card.levelSame')}
        </p>
      )}
      {measured && !current && <p className="hint" role="status">{t('editor.card.levelStale')}</p>}
    </div>
  )
}
