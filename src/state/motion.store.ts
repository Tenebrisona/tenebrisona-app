import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { MotionPreference } from '../shared/types/settings.types'

export type GraphicsEngine = 'webgl' | 'canvas2d'

interface MotionState {
  preference: MotionPreference
  /** What the operating system asks for (Windows: Accessibility > Visual effects > Animation effects). */
  systemReduced: boolean
  engine: GraphicsEngine | null
  /** GPU name, or why WebGL is not in use. */
  engineDetail: string
  fps: number | null

  setPreference: (preference: MotionPreference) => void
  setSystemReduced: (systemReduced: boolean) => void
  setEngine: (engine: GraphicsEngine, engineDetail: string) => void
  setFps: (fps: number | null) => void
}

export const useMotionStore = create<MotionState>((set) => ({
  preference: DEFAULT_SETTINGS.motion,
  systemReduced: false,
  engine: null,
  engineDetail: '',
  fps: null,

  setPreference: (preference) => set({ preference }),
  setSystemReduced: (systemReduced) => set({ systemReduced }),
  setEngine: (engine, engineDetail) => set({ engine, engineDetail }),
  setFps: (fps) => set({ fps })
}))

export function selectIsReduced(state: Pick<MotionState, 'preference' | 'systemReduced'>): boolean {
  return state.preference === 'auto' ? state.systemReduced : state.preference === 'reduced'
}

/** Also after the database is repaired, when what the app opened with was only the default. */
export async function loadMotionPreference(): Promise<void> {
  try {
    useMotionStore.getState().setPreference((await window.api.getSettings()).motion)
  } catch (error) {
    console.error('Could not load the settings', error)
  }
}

/**
 * Loads the saved preference and follows the system. CSS reads the outcome from
 * `data-motion` on <html>, because a media query cannot be overridden by the user's choice.
 */
export async function initMotion(): Promise<void> {
  const { setSystemReduced } = useMotionStore.getState()
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  setSystemReduced(query.matches)
  query.addEventListener('change', (e) => setSystemReduced(e.matches))

  await loadMotionPreference()

  const apply = () => {
    document.documentElement.dataset.motion = selectIsReduced(useMotionStore.getState()) ? 'reduced' : 'full'
  }
  apply()
  useMotionStore.subscribe(apply)

  if (import.meta.env.DEV) {
    const report = () => {
      const { preference, systemReduced, engine, engineDetail } = useMotionStore.getState()
      console.info('[motion]', { preference, systemReduced, engine, engineDetail, visibility: document.visibilityState })
    }
    report()
    useMotionStore.subscribe((state, previous) => {
      if (state.fps === previous.fps) report()
    })
  }
}

/** Applies the choice at once and takes it back if it could not be saved. */
export async function saveMotionPreference(preference: MotionPreference): Promise<void> {
  const { preference: previous, setPreference } = useMotionStore.getState()
  setPreference(preference)
  try {
    await window.api.updateSettings({ motion: preference })
  } catch (error) {
    setPreference(previous)
    throw error
  }
}
