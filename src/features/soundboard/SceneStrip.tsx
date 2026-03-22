import { useAudioStore } from '../../state/audio.store'
import { useScenesStore } from '../../state/scenes.store'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { describeStep } from './scene-form'
import { cancelScene, toggleScene, useScenePlayer } from './scene-player'

/** F9 and up belong to the window and to the system. */
const HOTKEYS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8']

/** SceneStrip — the scenes in Ao Vivo. The button of the one that runs shows its progress and cancels it. */
export default function SceneStrip() {
  const assets = useAudioStore((s) => s.assets)
  const scenes = useScenesStore((s) => s.scenes).filter(({ steps }) => steps.length > 0)
  const running = useScenePlayer((s) => s.running)
  useHotkeys({
    ...Object.fromEntries(HOTKEYS.slice(0, scenes.length).map((key, i) => [key.toLowerCase(), () => toggleScene(scenes[i])])),
    escape: cancelScene
  })
  if (scenes.length === 0) return null

  return (
    <section className="scene-strip" aria-label="Cenas">
      {scenes.map((scene, i) => {
        const { id, name, steps } = scene
        const run = running?.scene.id === id ? running.run : null
        return (
          <button
            key={id}
            type="button"
            className={`strip-button scene-button ${run ? 'is-running' : ''}`}
            title={name}
            aria-keyshortcuts={run ? 'Escape' : HOTKEYS[i]}
            onClick={() => toggleScene(scene)}
          >
            {run && <span className="scene-progress" style={{ width: `${(run.next / steps.length) * 100}%` }} aria-hidden="true" />}
            <span className="strip-name">{run ? `Cancelar ${name}` : name}</span>
            <span className="strip-detail">
              {run ? `${run.next + 1} de ${steps.length}: ${describeStep(steps[run.next], assets)}` : `${steps.length} ${steps.length === 1 ? 'passo' : 'passos'}`}
            </span>
            {(run || HOTKEYS[i]) && <kbd aria-hidden="true">{run ? 'Esc' : HOTKEYS[i]}</kbd>}
          </button>
        )
      })}
    </section>
  )
}
