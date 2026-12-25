import { useId, useState } from 'react'
import type { ChangeEvent } from 'react'
import { PiLightningFill } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { VOICE_CONTROLS } from '../../shared/voice-controls'
import { QUICK_KNOBS, VOICE_NAME_MAX_LENGTH, VOICE_PARAM_IDS, VOICE_PARAM_RANGES, VOICE_TEXT_IDS, VOICE_TEXTS } from '../../shared/voice-presets'
import type { CustomVoiceData, VoiceParamId } from '../../shared/voice-presets'
import { CONTROL_GROUPS } from './controls'

type VoiceEditorProps = {
  voice: CustomVoiceData
  onChange: (change: Partial<CustomVoiceData>) => void
}

/** Mount it again for another voice: it remembers how this one was when it was opened. */
export default function VoiceEditor({ voice, onChange }: VoiceEditorProps) {
  useLocale()
  const id = useId()
  const [opened] = useState(voice)
  const [name, setName] = useState(voice.name)
  const isNameEmpty = name.trim() === ''
  const knobs = voice.quick_knobs
  const isChanged = VOICE_PARAM_IDS.some((param) => voice[param] !== opened[param]) || knobs.join() !== opened.quick_knobs.join()

  const undo = () => {
    const values = Object.fromEntries(VOICE_PARAM_IDS.map((param) => [param, opened[param]])) as Record<VoiceParamId, number>
    onChange({ ...values, quick_knobs: opened.quick_knobs })
  }

  return (
    <div className="studio-editor">
      <div className="studio-name">
        <div className="field">
          <label htmlFor={`${id}-name`}>{t('voiceStudio.name')}</label>
          <input
            id={`${id}-name`}
            type="text"
            maxLength={VOICE_NAME_MAX_LENGTH}
            value={name}
            aria-invalid={isNameEmpty}
            aria-describedby={isNameEmpty ? `${id}-error` : undefined}
            onChange={(e) => {
              setName(e.target.value)
              const next = e.target.value.trim()
              if (next) onChange({ name: next })
            }}
          />
        </div>
        {/* Not disabled: the focus would be lost on the button that was just pressed */}
        <button type="button" aria-disabled={!isChanged} onClick={() => isChanged && undo()}>{t('voiceStudio.undo')}</button>
        {isNameEmpty && <p id={`${id}-error`} className="studio-problem">{t('voiceStudio.needName')}</p>}
      </div>
      <p className="hint">
        {t('voiceStudio.editorHint', { chosen: knobs.length, max: QUICK_KNOBS.max, min: QUICK_KNOBS.min })}
      </p>
      <div className="studio-groups">
        {CONTROL_GROUPS.map(({ id: group, params, master, hint }) => (
          <fieldset key={group}>
            <legend>{t(`voiceStudio.group.${group}`)}</legend>
            {params.map((param) => (
              <Control
                key={param}
                param={param}
                value={voice[param]}
                isOff={master !== undefined && param !== master && voice[master] === 0}
                isQuick={knobs.includes(param)}
                limit={knobs.includes(param)
                  ? knobs.length > QUICK_KNOBS.min ? null : t('voiceStudio.atMin', { min: QUICK_KNOBS.min })
                  : knobs.length < QUICK_KNOBS.max ? null : t('voiceStudio.atMax', { max: QUICK_KNOBS.max })}
                onValue={(value) => onChange({ [param]: value })}
                onQuick={() => onChange({ quick_knobs: knobs.includes(param) ? knobs.filter((knob) => knob !== param) : [...knobs, param] })}
              />
            ))}
            {hint && <p className="hint">{t(hint)}</p>}
          </fieldset>
        ))}
        <fieldset>
          <legend>{t('voiceStudio.group.acting')}</legend>
          {VOICE_TEXT_IDS.map((text) => {
            const field = {
              id: `${id}-${text}`,
              maxLength: VOICE_TEXTS[text],
              value: voice[text],
              onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ [text]: e.target.value })
            }
            return (
              <div key={text} className="field">
                <label htmlFor={field.id}>{t(`voiceStudio.text.${text}`)}</label>
                {text === 'acting_notes' ? <textarea rows={4} {...field} /> : <input type="text" {...field} />}
              </div>
            )
          })}
        </fieldset>
      </div>
    </div>
  )
}

type ControlProps = {
  param: VoiceParamId
  value: number
  isOff: boolean
  isQuick: boolean
  /** Why the quick control cannot be changed now. */
  limit: string | null
  onValue: (value: number) => void
  onQuick: () => void
}

function Control({ param, value, isOff, isQuick, limit, onValue, onQuick }: ControlProps) {
  useLocale()
  const { label, format } = VOICE_CONTROLS[param]
  const { min, max, step } = VOICE_PARAM_RANGES[param]
  const quickLabel = limit ? t('voiceStudio.quickLimit', { label, limit }) : t('voiceStudio.quick', { label })
  return (
    <div className="studio-control">
      <label className={isOff ? 'is-off' : ''}>
        <span>{label}</span>
        <output className="numeric" aria-hidden="true">{format(value)}</output>
        <input
          type="range"
          data-param={param}
          aria-label={label}
          aria-valuetext={format(value)}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={isOff}
          onChange={(e) => onValue(Number(e.target.value))}
        />
      </label>
      <button
        type="button"
        className="is-icon is-quiet"
        aria-pressed={isQuick}
        aria-label={quickLabel}
        title={quickLabel}
        // Not disabled: the focus would be lost on the button that was just pressed
        aria-disabled={limit !== null}
        onClick={() => limit === null && onQuick()}
      >
        <PiLightningFill aria-hidden="true" />
      </button>
    </div>
  )
}
