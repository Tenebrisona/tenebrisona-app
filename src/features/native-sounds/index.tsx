import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { PiPackageFill } from 'react-icons/pi'
import { NATIVE_SOUND_MODULES, NATIVE_SOUND_MODULE_LABELS, NATIVE_SOUND_SLOTS } from '../../audio/native-sound-slots'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import { NativeSounds } from '../../audio/NativeSounds'
import type { NativeSoundId, NativeSoundUpdate } from '../../shared/native-sounds'
import type { PackImportResult } from '../../shared/types/ipc'
import { useAudioStore } from '../../state/audio.store'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import PackSummaryModal from './PackSummaryModal'
import ResetAllModal from './ResetAllModal'
import SlotRow from './SlotRow'
import { isDefault } from './labels'
import './native-sounds.css'

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

/**
 * NativeSoundsPage — Efeitos Nativos: every sound that the app makes by itself. The
 * Keeper hears it, changes it or puts a file in its place, and the session follows.
 */
export default function NativeSoundsPage({ status: statusPlace }: { status: HTMLElement | null }) {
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

  const files = useMemo(
    () => assets.filter(({ file_path }) => file_path !== null).sort((a, b) => collator.compare(a.title, b.title) || a.id - b.id),
    [assets]
  )

  const change = useCallback(async (id: NativeSoundId, data: NativeSoundUpdate) => {
    try {
      await update(id, data)
      setError(null)
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError('Não foi possível salvar a mudança, e o som voltou ao que estava salvo. Tente de novo.')
    }
  }, [update])

  const restore = useCallback(async (id: NativeSoundId) => {
    try {
      await reset(id)
      setError(null)
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError('Não foi possível restaurar o som. Tente de novo.')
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
      setError('Não foi possível importar o pacote. Nada mudou. Confira se a pasta ainda está no lugar e tente de novo.')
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
        <p className="hint numeric" role="status">{changed === 0 ? 'Tudo no padrão' : `${changed} de ${configs.length} mudados`}</p>,
        statusPlace
      )}
      <div className="native-tools">
        {/* Neither is disabled: the focus comes back to them, from the work or from a dialog */}
        <button type="button" aria-disabled={!canImport} onClick={() => canImport && void bringPack()}>
          <PiPackageFill aria-hidden="true" />
          {isImporting ? 'Importando…' : 'Importar pacote'}
        </button>
        <p className="hint">Uma pasta com áudios e um <code>manifest.json</code>. Os originais não mudam.</p>
        <button type="button" className="is-quiet is-danger" aria-disabled={!canReset} onClick={() => canReset && setIsResetting(true)}>
          Restaurar todos
        </button>
      </div>

      {error && <p className="message is-error" role="alert">{error}</p>}
      {status === 'error' && (
        <div className="message is-error native-failed" role="alert">
          <p>Não foi possível ler os seus ajustes. Os sons tocam no padrão, e nada foi apagado.</p>
          <button type="button" onClick={() => void load()}>Tentar de novo</button>
        </div>
      )}

      <div className="native-list">
        {NATIVE_SOUND_MODULES.map((module) => (
          <section key={module} aria-labelledby={`native-${module}`}>
            <h3 id={`native-${module}`}>{NATIVE_SOUND_MODULE_LABELS[module]}</h3>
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
      {isResetting && <ResetAllModal onConfirm={() => reset('all')} onClose={() => setIsResetting(false)} />}
    </div>
  )
}
