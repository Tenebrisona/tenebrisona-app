import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { Shortcut } from '../../shared/shortcuts'

export interface ShortcutGroup {
  /** Where the keys work. */
  title: string
  /** `keys` are shown one by one, in this order. */
  items: Shortcut[]
}

const { cancelScene, effects, level1, level2, level3, nextTrack, push, pushFail, pushSuccess, scenes, vacuum } = SESSION_SHORTCUTS

/** A long row of keys fits in one: "1 a 9". */
const asRange = ({ keys, action }: Shortcut): Shortcut => ({ keys: [`${keys[0]} a ${keys.at(-1)}`], action })
/** The heading of the group already says where they work. */
const inLive = ({ keys, action }: Shortcut): Shortcut => ({ keys, action: action.replace(', no Ao Vivo', '') })

export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: 'Em todo o app',
    items: [{ keys: ['Esc'], action: 'Fecha a janela que está por cima. Fora de uma investigação, volta ao menu principal.' }]
  },
  {
    title: 'Na investigação',
    items: [
      level1, level2, level3, vacuum, push, pushSuccess, pushFail, asRange(effects),
      { keys: ['Setas'], action: 'Esquerda e direita trocam a aba em foco no Preparo' }
    ]
  },
  { title: 'Só no Ao Vivo', items: [asRange(inLive(scenes)), inLive(cancelScene), inLive(nextTrack)] }
]
