import { PiListNumbersBold, PiWavesBold } from 'react-icons/pi'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { ContinuousScene, Scene, SequentialScene } from '../../shared/types/investigation.types'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { sceneCover } from './button-cover'
import CoverBackdrop from './CoverBackdrop'
import { describeStep, describeStepBriefly } from './scene-form'
import { toggleScene, useAtmosphere, useScenePlayer } from './scene-player'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

const HOTKEYS = SESSION_SHORTCUTS.scenes.keys

/** SceneStrip — the scenes in Ao Vivo. The button of one that is on says how it goes, and ends it. */
export default function SceneStrip({ scenes }: { scenes: readonly Scene[] }) {
  useLocale()
  const shortcuts = useShortcutsStore((s) => s.mode)
  useHotkeys(Object.fromEntries(HOTKEYS.slice(0, scenes.length).map((key, i) => [key.toLowerCase(), () => toggleScene(scenes[i])])), shortcuts)

  return (
    <section className="scene-strip" aria-label={t('sounds.scenes')}>
      {scenes.map((scene, i) => scene.kind === 'continuous'
        ? <AtmosphereButton key={scene.id} scene={scene} hotkey={HOTKEYS[i]} />
        : <SequenceButton key={scene.id} scene={scene} hotkey={HOTKEYS[i]} />)}
    </section>
  )
}

function SequenceButton({ scene, hotkey }: { scene: SequentialScene; hotkey: string | undefined }) {
  const assets = useAudioStore((s) => s.assets)
  const all = useScenesStore((s) => s.scenes)
  const running = useScenePlayer((s) => s.running)
  const { id, name, steps, notes } = scene
  const run = running?.scene.id === id ? running.run : null
  const count = run && t('sounds.progress', { step: run.next + 1, total: steps.length })
  const progress = run && `${count}: ${describeStep(steps[run.next], assets, all)}`
  return (
    <button
      type="button"
      className={`strip-button scene-button ${run ? 'is-running' : ''}`}
      title={progress ? t('sounds.sceneProgress', { name, progress }) : withNotes(tn('sounds.sceneSteps', steps.length, { name }), notes)}
      aria-label={progress ? t('sounds.cancelRunning', { name, progress }) : undefined}
      aria-keyshortcuts={run ? 'Escape' : hotkey}
      onClick={() => toggleScene(scene)}
    >
      {run && <span className="scene-progress" style={{ width: `${(run.next / steps.length) * 100}%` }} aria-hidden="true" />}
      <PiListNumbersBold aria-hidden="true" />
      <span className="strip-name">{name}</span>
      {run && <span className="strip-detail">{count}: {describeStepBriefly(steps[run.next], assets, all)}</span>}
      {(run || hotkey) && <kbd aria-hidden="true">{run ? SESSION_SHORTCUTS.cancelScene.keys[0] : hotkey}</kbd>}
      <CoverBackdrop cover={sceneCover(scene, assets, [])} />
    </button>
  )
}

function AtmosphereButton({ scene, hotkey }: { scene: ContinuousScene; hotkey: string | undefined }) {
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const { scene: current, layerIds, stemIds } = useAtmosphere()
  const playingIds = usePlayingIds()
  const { id, name, notes } = scene
  const isOn = current?.id === id
  const detail = isOn ? tn('live.active', [...layerIds, ...stemIds].filter((layer) => playingIds.has(layer)).length) : null
  return (
    <button
      type="button"
      className={`strip-button scene-button ${isOn ? 'is-running' : ''}`}
      title={detail ? t('sounds.sceneProgress', { name, progress: detail }) : withNotes(name, notes)}
      aria-label={detail ? t('live.stopRunning', { name, detail }) : undefined}
      aria-keyshortcuts={hotkey}
      onClick={() => toggleScene(scene)}
    >
      <PiWavesBold aria-hidden="true" />
      <span className="strip-name">{name}</span>
      {detail && <span className="strip-detail">{detail}</span>}
      {hotkey && <kbd aria-hidden="true">{hotkey}</kbd>}
      <CoverBackdrop cover={sceneCover(scene, assets, playlists)} />
    </button>
  )
}

const withNotes = (text: string, notes: string) => (notes ? `${text}\n${notes}` : text)
