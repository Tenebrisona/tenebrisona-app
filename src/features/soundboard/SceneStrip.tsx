import { useAudioStore } from '../../state/audio.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { describeStep, describeStepBriefly } from './scene-form'
import { cancelScene, toggleScene, useScenePlayer } from './scene-player'

const HOTKEYS = SESSION_SHORTCUTS.scenes.keys

/** SceneStrip — the scenes in Ao Vivo. The button of the one that runs shows its progress and cancels it. */
export default function SceneStrip() {
  const assets = useAudioStore((s) => s.assets)
  const scenes = useScenesStore((s) => s.scenes).filter(({ steps }) => steps.length > 0)
  const running = useScenePlayer((s) => s.running)
  const shortcuts = useShortcutsStore((s) => s.mode)
  useHotkeys({
    ...Object.fromEntries(HOTKEYS.slice(0, scenes.length).map((key, i) => [key.toLowerCase(), () => toggleScene(scenes[i])])),
    escape: cancelScene
  }, shortcuts)
  if (scenes.length === 0) return <p className="hint">Nenhuma cena. Crie no Preparo.</p>

  return (
    <section className="scene-strip" aria-label="Cenas">
      {scenes.map((scene, i) => {
        const { id, name, steps } = scene
        const run = running?.scene.id === id ? running.run : null
        const count = run && `${run.next + 1} de ${steps.length}`
        const progress = run && `${count}: ${describeStep(steps[run.next], assets)}`
        return (
          <button
            key={id}
            type="button"
            className={`strip-button scene-button ${run ? 'is-running' : ''}`}
            title={progress ? `${name}, ${progress}` : `${name}, ${steps.length} ${steps.length === 1 ? 'passo' : 'passos'}`}
            aria-label={run ? `Cancelar ${name}, ${progress}` : undefined}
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
