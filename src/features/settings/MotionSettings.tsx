import { useState } from 'react'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { MotionPreference } from '../../shared/types/settings.types'
import { useMenuStore } from '../../state/menu.store'
import { saveMotionPreference, useMotionStore } from '../../state/motion.store'
import Check from './Check'

const options = (): { value: MotionPreference; label: string; description: string }[] => [
  { value: 'auto', label: t('settings.motionAuto'), description: t('settings.motionAutoHint') },
  { value: 'full', label: t('settings.motionFull'), description: t('settings.motionFullHint') },
  { value: 'reduced', label: t('settings.motionReduced'), description: t('settings.motionReducedHint') }
]

export default function MotionSettings() {
  useLocale()
  const preference = useMotionStore((s) => s.preference)
  const hasGrain = useMenuStore((s) => s.analogGrainEnabled)
  const saveMenu = useMenuStore((s) => s.save)
  const [failure, setFailure] = useState<'settings.choiceNotSaved' | 'settings.changeNotSaved' | null>(null)

  const attempt = async (action: () => Promise<void>, message: NonNullable<typeof failure>) => {
    setFailure(null)
    try {
      await action()
    } catch (cause) {
      console.error('[Settings]', cause)
      setFailure(message)
    }
  }

  return (
    <section>
      <fieldset className="settings-radios">
        <legend>{t('settings.motion')}</legend>
        {options().map(({ value, label, description }) => (
          <label key={value}>
            <input
              type="radio"
              name="motion"
              value={value}
              checked={preference === value}
              aria-labelledby={`motion-${value}`}
              aria-describedby={`motion-${value}-description`}
              onChange={() => void attempt(() => saveMotionPreference(value), 'settings.choiceNotSaved')}
            />
            <span>
              <span id={`motion-${value}`}>{label}</span>
              <small id={`motion-${value}-description`}>{description}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="settings-group">
        <Check
          id="settings-grain"
          label={t('settings.grain')}
          description={t('settings.grainHint')}
          checked={hasGrain}
          onChange={(checked) => void attempt(() => saveMenu({ analogGrainEnabled: checked }), 'settings.changeNotSaved')}
        />
      </div>
      {failure && <p className="message is-error" role="alert">{t(failure)}</p>}
    </section>
  )
}
