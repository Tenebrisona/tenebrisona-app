import type { BoutKind } from '../shared/types/sanity.types'

export type PsychologicalPreviewTarget =
  /** The deformation, over what is playing or over an old record, and one sting. */
  | { type: 'bout'; kind: BoutKind }
  /** One file of a pool. */
  | { type: 'stinger'; id: number }

/** PsychologicalPreview — lets the Keeper hear a bout or one file of a pool, outside the session. */
class PsychologicalPreviewClass {
  private static instance: PsychologicalPreviewClass
  private current: PsychologicalPreviewTarget | null = null
  private readonly listeners = new Set<() => void>()

  private constructor() {}

  static getInstance(): PsychologicalPreviewClass {
    if (!PsychologicalPreviewClass.instance) {
      PsychologicalPreviewClass.instance = new PsychologicalPreviewClass()
    }
    return PsychologicalPreviewClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** The same object until it changes. */
  getPlaying = (): PsychologicalPreviewTarget | null => this.current

  async play(target: PsychologicalPreviewTarget): Promise<void> {
    this.set(target)
  }

  stop(): void {
    if (this.current) this.set(null)
  }

  private set(current: PsychologicalPreviewTarget | null): void {
    this.current = current
    this.listeners.forEach((listener) => listener())
  }
}

export const PsychologicalPreview = PsychologicalPreviewClass.getInstance()
