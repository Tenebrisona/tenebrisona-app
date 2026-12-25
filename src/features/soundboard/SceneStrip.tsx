import { useAudioStore } from '../../state/audio.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { describeStep, describeStepBriefly } from './scene-form'
import { cancelScene, toggleScene, useScenePlayer } from './scene-player'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

const HOTKEYS = SESSION_SHORTCUTS.scenes.keys

/** SceneStrip — the scenes in Ao Vivo. The button of the one that runs shows its progress and cancels it. */
export default function SceneStrip() {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const scenes = useScenesStore((s) => s.scenes).filter((scene) => scene.kind === 'sequential').filter(({ steps }) => steps.length > 0)
  const running = useScenePlayer((s) => s.running)
  const shortcuts = useShortcutsStore((s) => s.mode)
  useHotkeys({
    ...Object.fromEntries(HOTKEYS.slice(0, scenes.length).map((key, i) => [key.toLowerCase(), () => toggleScene(scenes[i])])),
    escape: cancelScene
  }, shortcuts)
  if (scenes.length === 0) return <p className="hint">{t('sounds.noScenesLive')}</p>

  return (
    <section className="scene-strip" aria-label={t('sounds.scenes')}>
      {scenes.map((scene, i) => {
        const { id, name, steps } = scene
        const run = running?.scene.id === id ? running.run : null
        const count = run && t('sounds.progress', { step: run.next + 1, total: steps.length })
        const progress = run && `${count}: ${describeStep(steps[run.next], assets)}`
        return (
          <button
            key={id}
            type="button"
            className={`strip-button scene-button ${run ? 'is-running' : ''}`}
            title={progress ? t('sounds.sceneProgress', { name, progress }) : tn('sounds.sceneSteps', steps.length, { name })}
            aria-label={progress ? t('sounds.cancelRunning', { name, progress }) : undefined}
            aria-keyshortcuts={run ? 'Escape' : HOTKEYS[i]}
            onClick={() => toggleScene(scene)}
          >
            {run && <span className="scene-progress" style={{ width: `${(run.next / steps.length) * 100}%` }} aria-hidden="true" />}
            <span className="strip-name">{name}</span>
            {run && <span className="strip-detail">{count}: {describeStepBriefly(steps[run.next], assets)}</span>}
            {(run || HOTKEYS[i]) && <kbd aria-hidden="true">{run ? SESSION_SHORTCUTS.cancelScene.keys[0] : HOTKEYS[i]}</kbd>}
          </button>
        )
      })}
    </section>
  )
}
