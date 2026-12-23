import { PiSpeakerSlashFill } from 'react-icons/pi'
import { useMythosStore } from '../../state/mythos.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { keyLabel } from '../../shared/shortcuts'
import type { SessionMode } from '../../state/audio.store'
import CompatibleMusic from './CompatibleMusic'
import { LEVELS, toggleVacuum, VACUUM_HOTKEY } from './levels'
import './mythos-meter.css'

/** MythosMeter — three levels of tension and the drop to silence. Preparo also suggests music, for which Ao Vivo has no room. */
export default function MythosMeter({ mode }: { mode: SessionMode }) {
  const level = useMythosStore((s) => s.level)
  const isVacuum = useMythosStore((s) => s.isVacuum)
  const dispatch = useMythosStore((s) => s.dispatch)
  const shortcuts = useShortcutsStore((s) => s.mode)
  const vacuumKey = keyLabel(VACUUM_HOTKEY, shortcuts)

  return (
    <section className="mythos-meter" aria-label="Mythos Meter">
      <div className="mythos-levels" role="group" aria-label="Nível de tensão">
        {LEVELS.map((item) => (
          <button
            key={item.level}
            type="button"
            className={`mythos-level is-${item.level}`}
            aria-pressed={level === item.level}
            aria-label={`Nível ${item.level}: ${item.name}`}
            aria-keyshortcuts={keyLabel(item.hotkey, shortcuts)}
            onClick={() => dispatch({ type: 'level_set', level: item.level })}
          >
            <span className="mythos-numeral" aria-hidden="true">{item.numeral}</span>
            <span className="mythos-text" aria-hidden="true">
              <span className="mythos-name">{item.name}</span>
              <span className="mythos-sound">{item.sound}</span>
            </span>
            {shortcuts !== 'off' && <kbd aria-hidden="true">{keyLabel(item.hotkey, shortcuts)}</kbd>}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="mythos-vacuum"
        aria-pressed={isVacuum}
        aria-keyshortcuts={vacuumKey}
        onClick={toggleVacuum}
      >
        <PiSpeakerSlashFill className="mythos-numeral" aria-hidden="true" />
        <span className="mythos-text">
          <span className="mythos-name">{isVacuum ? 'Vácuo ativo' : 'Vácuo'} </span>
          <span className="mythos-sound">{isVacuum ? 'aperte para voltar' : 'corta tudo na hora'}</span>
        </span>
        {vacuumKey && <kbd aria-hidden="true">{vacuumKey}</kbd>}
      </button>
      {mode === 'prep' && <CompatibleMusic />}
    </section>
  )
}
