import { useEffect, useId, useState } from 'react'
import {
  COLOR_ACCENTS, DELIVERY_STYLES, ERAS, INTENSITIES, LAYER_ROLES, METADATA_TEXTS, MOODS, MYTHOS_AFFINITIES, SFX_CATEGORIES, SPACE_KINDS,
  TIME_SIGNATURES, WEATHER_TIMES
} from '../../shared/asset-metadata'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { AssetCredit, AssetType } from '../../shared/types/investigation.types'
import { useVoicesStore } from '../../state/voices.store'
import AssetUsageList from './AssetUsageList'
import type { CardDraft } from './card-draft'
import type { AssetCollections } from './useAssetCollections'

type GrimoireCardProps = {
  assetId: number
  /** The type of the draft: it says which fields are shown. The others are kept. */
  type: AssetType
  card: CardDraft
  credit: AssetCredit | null
  collections: AssetCollections
  onChange: (change: Partial<CardDraft>) => void
}

/** What the Keeper writes about a sound. Only the linked voice changes how it is heard. */
export default function GrimoireCard({ assetId, type, card, credit, collections, onChange }: GrimoireCardProps) {
  useLocale()
  const id = useId()
  const [isOpen, setIsOpen] = useState(false)

  /** A list whose empty choice means that the Keeper did not say. */
  const choice = <V extends string>(name: string, label: string, value: V | null, values: readonly V[], textOf: (value: V) => string, set: (value: V | null) => void) => (
    <div className="field">
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <select id={`${id}-${name}`} value={value ?? ''} onChange={(e) => set((e.target.value || null) as V | null)}>
        <option value="">{t('editor.card.unset')}</option>
        {values.map((item) => <option key={item} value={item}>{textOf(item)}</option>)}
      </select>
    </div>
  )

  const text = (name: keyof typeof METADATA_TEXTS, label: string, isWide = false) => (
    <div className={`field${isWide ? ' is-wide' : ''}`}>
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <input
        id={`${id}-${name}`}
        type="text"
        value={card[name] ?? ''}
        maxLength={METADATA_TEXTS[name]}
        autoComplete="off"
        onChange={(e) => onChange({ [name]: e.target.value })}
      />
    </div>
  )

  return (
    <details className="grimoire-card" open={isOpen} onToggle={(e) => setIsOpen(e.currentTarget.open)}>
      <summary>{t('editor.card.sheet')}</summary>
      {/* Nothing is asked of the database while it is closed */}
      {isOpen && (
        <div className="grimoire-card-body">
          {choice('era', t('editor.card.era'), card.era, ERAS, (value) => t(`grimoire.era.${value}`), (era) => onChange({ era }))}
          <div className="grimoire-choice" role="group" aria-labelledby={`${id}-intensity`}>
            <span id={`${id}-intensity`}>{t('editor.card.intensity')}</span>
            <div className="segments">
              {[null, ...INTENSITIES].map((value) => (
                <button key={value ?? 'unset'} type="button" aria-pressed={card.intensity === value} onClick={() => onChange({ intensity: value })}>
                  {value === null ? t('editor.card.unset') : t(`grimoire.intensity.${value}`)}
                </button>
              ))}
            </div>
          </div>

          {type === 'music' && (
            <>
              {choice('affinity', t('editor.card.affinity'), card.mythos_affinity, MYTHOS_AFFINITIES,
                (value) => t(`grimoire.mythos.${value}`), (mythos_affinity) => onChange({ mythos_affinity }))}
              {choice('mood', t('editor.card.mood'), card.mood, MOODS, (value) => t(`grimoire.mood.${value}`), (mood) => onChange({ mood }))}
              {text('instrumentation', t('editor.card.instrumentation'))}
              {choice('time', t('editor.card.timeSignature'), card.time_signature, TIME_SIGNATURES,
                (value) => t(`grimoire.time.${value}`), (time_signature) => onChange({ time_signature }))}
            </>
          )}
          {type === 'ambience' && (
            <>
              {choice('space', t('editor.card.space'), card.space_kind, SPACE_KINDS,
                (value) => t(`grimoire.space.${value}`), (space_kind) => onChange({ space_kind }))}
              {choice('weather', t('editor.card.weather'), card.weather_time, WEATHER_TIMES,
                (value) => t(`grimoire.weather.${value}`), (weather_time) => onChange({ weather_time }))}
              {choice('layer', t('editor.card.layer'), card.layer_role, LAYER_ROLES,
                (value) => t(`grimoire.layer.${value}`), (layer_role) => onChange({ layer_role }))}
            </>
          )}
          {type === 'sfx' && (
            <>
              {choice('category', t('editor.card.category'), card.sfx_category, SFX_CATEGORIES,
                (value) => t(`grimoire.sfx.${value}`), (sfx_category) => onChange({ sfx_category }))}
              <div className="grimoire-choice is-wide" role="group" aria-labelledby={`${id}-color`}>
                <span id={`${id}-color`}>{t('editor.card.color')}</span>
                <div className="grimoire-colors">
                  {COLOR_ACCENTS.map((color) => (
                    <button key={color} type="button" data-accent={color} aria-pressed={card.color_accent === color} onClick={() => onChange({ color_accent: color })}>
                      <span className="accent-swatch" aria-hidden="true" />
                      {t(`grimoire.color.${color}`)}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          {type === 'voice' && (
            <>
              {text('character_name', t('editor.card.character'))}
              {choice('delivery', t('editor.card.delivery'), card.delivery_style, DELIVERY_STYLES,
                (value) => t(`grimoire.delivery.${value}`), (delivery_style) => onChange({ delivery_style }))}
              {text('transcript_cue', t('editor.card.cue'), true)}
              <LinkedVoice value={card.linked_voice_preset_id} onChange={(linked_voice_preset_id) => onChange({ linked_voice_preset_id })} />
            </>
          )}

          {text('artist', t('editor.card.artist'))}
          {text('album', t('editor.card.album'))}

          <fieldset className="grimoire-collections is-wide">
            <legend>{t('editor.card.collections')}</legend>
            {collections.status === 'error' && <p className="message is-error" role="alert">{t('editor.card.collectionsFailed')}</p>}
            {collections.status === 'ready' && collections.collections.length === 0 && <p className="hint">{t('editor.card.noCollections')}</p>}
            {collections.collections.map((collection) => (
              <label key={collection.id}>
                <input type="checkbox" checked={collections.chosen.has(collection.id)} onChange={() => collections.toggle(collection.id)} />
                {collection.name}
              </label>
            ))}
          </fieldset>

          {credit && (
            <div className="grimoire-credit is-wide">
              <h4>{t('editor.card.credit')}</h4>
              <p>{t('editor.card.creditText', { pack: credit.pack_name, author: credit.author, license: credit.license })}</p>
              <p className="hint">{credit.source_url}</p>
            </div>
          )}
          <div className="is-wide">
            <AssetUsageList assetId={assetId} />
          </div>
        </div>
      )}
    </details>
  )
}

/** The voice of the studio that this recording goes through. Only the ones that the Keeper created. */
function LinkedVoice({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  useLocale()
  const id = useId()
  const voices = useVoicesStore((s) => s.voices)
  const load = useVoicesStore((s) => s.load)

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="field is-wide">
      <label htmlFor={id}>{t('editor.card.voice')}</label>
      <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{t('editor.card.noVoice')}</option>
        {voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.name}</option>)}
      </select>
    </div>
  )
}
