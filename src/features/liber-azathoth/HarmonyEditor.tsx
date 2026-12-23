import { useId, useRef } from 'react'
import { keyLabel, MAX_BPM, MIN_BPM, MUSICAL_KEYS } from '../../shared/harmony'
import type { MusicalKey } from '../../shared/harmony'

type HarmonyEditorProps = {
  bpm: string
  musicalKey: MusicalKey | null
  isBpmInvalid: boolean
  onBpm: (text: string) => void
  onKey: (key: MusicalKey | null) => void
}

/** Corrects or clears what the analysis found. */
export default function HarmonyEditor({ bpm, musicalKey, isBpmInvalid, onBpm, onKey }: HarmonyEditorProps) {
  const id = useId()
  const bpmRef = useRef<HTMLInputElement>(null)

  return (
    <div className="library-harmony">
      <div className="field">
        <label htmlFor={`${id}-bpm`}>BPM</label>
        <input
          ref={bpmRef}
          id={`${id}-bpm`}
          type="text"
          inputMode="decimal"
          value={bpm}
          autoComplete="off"
          placeholder="Sem pulso"
          aria-invalid={isBpmInvalid}
          aria-describedby={isBpmInvalid ? `${id}-error` : undefined}
          onChange={(e) => onBpm(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-key`}>Tom</label>
        <select id={`${id}-key`} value={musicalKey ?? ''} onChange={(e) => onKey((e.target.value || null) as MusicalKey | null)}>
          <option value="">Sem tom</option>
          {MUSICAL_KEYS.map((key) => <option key={key} value={key}>{keyLabel(key)}</option>)}
        </select>
      </div>
      <button
        type="button"
        className="is-quiet"
        aria-label="Limpar BPM e tom"
        disabled={bpm === '' && musicalKey === null}
        onClick={() => {
          onBpm('')
          onKey(null)
          bpmRef.current?.focus() // this button is about to be disabled
        }}
      >
        Limpar
      </button>
      {isBpmInvalid && (
        <p id={`${id}-error`} className="library-field-error" role="alert">
          BPM inválido. Use um número de {MIN_BPM} a {MAX_BPM}, ou deixe vazio.
        </p>
      )}
    </div>
  )
}
