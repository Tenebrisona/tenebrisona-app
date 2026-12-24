import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { PiPackageFill } from 'react-icons/pi'
import { NATIVE_SOUND_MODULES, NATIVE_SOUND_SLOTS } from '../../audio/native-sound-slots'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import { NativeSounds } from '../../audio/NativeSounds'
import type { NativeSoundId, NativeSoundUpdate } from '../../shared/native-sounds'
import type { PackImportResult } from '../../shared/types/ipc'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { useAudioStore } from '../../state/audio.store'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import PackSummaryModal from './PackSummaryModal'
import ResetAllModal from './ResetAllModal'
import SlotRow from './SlotRow'
import { isDefault } from './labels'
import './native-sounds.css'

/**
 * NativeSoundsPage — Efeitos Nativos: every sound that the app makes by itself. The
 * Keeper hears it, changes it or puts a file in its place, and the session follows.
 */
export default function NativeSoundsPage({ status: statusPlace }: { status: HTMLElement | null }) {
  const locale = useLocale()
  const { configs, status, load, update, reset, importPack } = useNativeSoundsStore()
  const assets = useAudioStore((s) => s.assets)
  const problems = useSyncExternalStore(NativeSounds.subscribeProblems, NativeSounds.getProblems)
  const playing = useSyncExternalStore(NativeSoundPreview.subscribe, NativeSoundPreview.getPlaying)
  const [open, setOpen] = useState<NativeSoundId | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [pack, setPack] = useState<PackImportResult | null>(null)

  // A preview belongs to this page: it must not go on into the session
  useEffect(() => () => NativeSoundPreview.stop(), [])

  const files = useMemo(() => {
    const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
    return assets.filter(({ file_path }) => file_path !== null).sort((a, b) => collator.compare(a.title, b.title) || a.id - b.id)
  }, [assets, locale])

  const change = useCallback(async (id: NativeSoundId, data: NativeSoundUpdate) => {
    try {
      await update(id, data)
      setError(null)
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError(t('nativeSounds.saveFailed'))
    }
  }, [update])

  const restore = useCallback(async (id: NativeSoundId) => {
    try {
      await reset(id)
      setError(null)
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError(t('nativeSounds.resetOneFailed'))
    }
  }, [reset])

  const listen = useCallback((id: NativeSoundId) => {
    if (NativeSoundPreview.getPlaying() === id) NativeSoundPreview.stop()
    else void NativeSoundPreview.play(id)
  }, [])

  const bringPack = async () => {
    setIsImporting(true)
    setError(null)
    try {
      setPack(await importPack())
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError(t('nativeSounds.packFailed'))
    } finally {
      setIsImporting(false)
    }
  }

  const changed = configs.filter((config) => !isDefault(config)).length
  const canImport = !isImporting && status === 'ready'
  const canReset = changed > 0 && status === 'ready'

  return (
    <div className="native-sounds">
      {statusPlace && createPortal(
        <p className="hint numeric" role="status">{changed === 0 ? t('nativeSounds.allDefault') : t('nativeSounds.changed', { changed, total: configs.length })}</p>,
        statusPlace
      )}
      <div className="native-tools">
        {/* Neither is disabled: the focus comes back to them, from the work or from a dialog */}
        <button type="button" aria-disabled={!canImport} onClick={() => canImport && void bringPack()}>
          <PiPackageFill aria-hidden="true" />
          {isImporting ? t('nativeSounds.importing') : t('nativeSounds.importPack')}
        </button>
        <p className="hint">{t('nativeSounds.packHintBefore')} <code>manifest.json</code>{t('nativeSounds.packHintAfter')}</p>
        <button type="button" className="is-quiet is-danger" aria-disabled={!canReset} onClick={() => canReset && setIsResetting(true)}>
          {t('nativeSounds.resetAll')}
        </button>
      </div>

      {error && <p className="message is-error" role="alert">{error}</p>}
      {status === 'error' && (
        <div className="message is-error native-failed" role="alert">
          <p>{t('nativeSounds.loadFailed')}</p>
          <button type="button" onClick={() => void load()}>{t('common.retry')}</button>
        </div>
      )}

      <div className="native-list">
        {NATIVE_SOUND_MODULES.map((module) => (
          <section key={module} aria-labelledby={`native-${module}`}>
            <h3 id={`native-${module}`}>{t(`nativeSounds.module.${module}`)}</h3>
            <ul>
              {NATIVE_SOUND_SLOTS.map((slot, i) => slot.module === module && (
                <SlotRow
                  key={slot.id}
                  slot={slot}
                  config={configs[i]}
                  files={files}
                  problem={problems.get(slot.id) ?? null}
                  isPlaying={playing === slot.id}
                  isOpen={open === slot.id}
                  isLocked={status !== 'ready'}
                  onListen={listen}
                  onToggle={setOpen}
                  onChange={change}
                  onReset={restore}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {pack && <PackSummaryModal result={pack} problems={problems} onClose={() => setPack(null)} />}
      {isResetting && <ResetAllModal count={configs.length} onConfirm={() => reset('all')} onClose={() => setIsResetting(false)} />}
    </div>
  )
}
