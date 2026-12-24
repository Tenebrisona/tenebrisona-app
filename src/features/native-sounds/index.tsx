import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { PiExportFill, PiPackageFill } from 'react-icons/pi'
import { slotOf } from '../../audio/native-sound-slots'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import type { NativeSoundId } from '../../shared/native-sounds'
import type { PackExportResult, PackImportResult } from '../../shared/types/ipc'
import { t } from '../../shared/i18n'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import type { EffectsPageProps } from './file-actions'
import ExportNotice from './ExportNotice'
import PackSummaryModal from './PackSummaryModal'
import ResetModal from './ResetModal'
import SlotRow from './SlotRow'
import { isDefault, NATIVE_TAB_MODULES, NATIVE_TAB_SLOTS } from './labels'
import { useSlots } from './useSlots'
import './native-sounds.css'

/**
 * NativeSoundsPage — Efeitos Nativos: the sounds that the app makes for the Mythos Meter
 * and for a pushed roll. The Keeper hears each one, changes it or puts a file in its place,
 * and the session follows. The rows are also used by Efeitos Psicológicos.
 */
export default function NativeSoundsPage({ status: statusPlace, notice, fileActions }: EffectsPageProps) {
  const { configs, status, load, reset, files, problems, playing, error, setError, change, listen } = useSlots()
  const importPack = useNativeSoundsStore((s) => s.importPack)
  const [open, setOpen] = useState<NativeSoundId | null>(null)
  const exportPack = useNativeSoundsStore((s) => s.exportPack)
  const [busy, setBusy] = useState<'import' | 'export' | null>(null)
  const [exported, setExported] = useState<PackExportResult | null>(null)
  const [isResetting, setIsResetting] = useState(false)
  const [pack, setPack] = useState<PackImportResult | null>(null)

  // A preview belongs to this page: it must not go on into the session
  useEffect(() => () => NativeSoundPreview.stop(), [])

  const restore = useCallback(async (id: NativeSoundId) => {
    try {
      await reset(id)
      setError(null)
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError(t('nativeSounds.resetOneFailed'))
    }
  }, [reset, setError])

  const bringPack = async () => {
    setBusy('import')
    setError(null)
    setExported(null)
    try {
      setPack(await importPack())
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError(t('nativeSounds.packFailed'))
    } finally {
      setBusy(null)
    }
  }

  const savePack = async () => {
    setBusy('export')
    setError(null)
    setExported(null)
    try {
      setExported(await exportPack())
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError(t('nativeSounds.exportFailed'))
    } finally {
      setBusy(null)
    }
  }

  const total = NATIVE_TAB_SLOTS.length
  const changed = configs.filter((config) => NATIVE_TAB_SLOTS.includes(config.slot_id) && !isDefault(config)).length
  const canUsePacks = busy === null && status === 'ready'
  const canReset = changed > 0 && status === 'ready'

  return (
    <div className="native-sounds">
      {statusPlace && createPortal(
        <p className="hint numeric" role="status">{changed === 0 ? t('nativeSounds.allDefault') : t('nativeSounds.changed', { changed, total })}</p>,
        statusPlace
      )}
      <div className="native-tools">
        {/* None is disabled: the focus comes back to them, from the work or from a dialog */}
        <button type="button" aria-disabled={!canUsePacks} onClick={() => canUsePacks && void bringPack()}>
          <PiPackageFill aria-hidden="true" />
          {busy === 'import' ? t('nativeSounds.importing') : t('nativeSounds.importPack')}
        </button>
        <button type="button" title={t('nativeSounds.exportHint')} aria-disabled={!canUsePacks} onClick={() => canUsePacks && void savePack()}>
          <PiExportFill aria-hidden="true" />
          {busy === 'export' ? t('nativeSounds.exporting') : t('nativeSounds.exportPack')}
        </button>
        <p className="hint">{t('nativeSounds.packHintBefore')} <code>manifest.json</code>{t('nativeSounds.packHintAfter')}</p>
        <button type="button" className="is-quiet is-danger" aria-disabled={!canReset} onClick={() => canReset && setIsResetting(true)}>
          {t('nativeSounds.resetAll')}
        </button>
      </div>

      {notice}
      {error && <p className="message is-error" role="alert">{error}</p>}
      {exported && <ExportNotice result={exported} />}
      {status === 'error' && (
        <div className="message is-error native-failed" role="alert">
          <p>{t('nativeSounds.loadFailed')}</p>
          <button type="button" onClick={() => void load()}>{t('common.retry')}</button>
        </div>
      )}

      <div className="native-list">
        {NATIVE_TAB_MODULES.map((module) => (
          <section key={module} aria-labelledby={`native-${module}`}>
            <h3 id={`native-${module}`}>{t(`nativeSounds.module.${module}`)}</h3>
            <ul>
              {configs.map((config) => slotOf(config.slot_id).module === module && (
                <SlotRow
                  key={config.slot_id}
                  slot={slotOf(config.slot_id)}
                  config={config}
                  files={files}
                  fileActions={fileActions}
                  problem={problems.get(config.slot_id) ?? null}
                  isPlaying={playing === config.slot_id}
                  isOpen={open === config.slot_id}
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
      {isResetting && (
        <ResetModal title={t('nativeSounds.resetAllTitle')} action={t('nativeSounds.resetAll')} onConfirm={() => reset(NATIVE_TAB_SLOTS)} onClose={() => setIsResetting(false)}>
          <p>{t('nativeSounds.resetAllBody', { count: total })}</p>
        </ResetModal>
      )}
    </div>
  )
}
