import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { Shortcut } from '../../shared/shortcuts'
import type { ShortcutMode } from '../../shared/types/settings.types'

export interface ShortcutGroup {
  /** Where the keys work. */
  title: string
  /** `keys` are shown one by one, in this order. */
  items: Shortcut[]
}

const { cancelScene, effects, level1, level2, level3, nextTrack, push, pushFail, pushSuccess, scenes, undoLoss, vacuum } = SESSION_SHORTCUTS

/** Without the keys that the mode turned off, and without the line that lost all of them. */
function inMode({ keys, action }: Shortcut, mode: ShortcutMode): Shortcut[] {
  const labels = keys.flatMap((key) => keyLabel(key, mode) ?? [])
  return labels.length > 0 ? [{ keys: labels, action }] : []
}
/** A long row of keys fits in one: "1 a 9". */
const asRange = ({ keys, action }: Shortcut, mode: ShortcutMode): Shortcut[] =>
  inMode({ keys: [keys[0]], action }, mode).map((item) => ({ keys: [`${item.keys[0]} a ${keys.at(-1)}`], action }))
/** The heading of the group already says where they work. */
const inLive = ({ keys, action }: Shortcut): Shortcut => ({ keys, action: action.replace(', no Ao Vivo', '') })

export function shortcutGroups(mode: ShortcutMode): ShortcutGroup[] {
  // R is already down when they answer, so Alt is not asked of them
  const answerMode = mode === 'alt' ? 'on' : mode
  return [
    {
      title: 'Em todo o app',
      items: [{ keys: ['Esc'], action: 'Fecha a janela que está por cima. Fora de uma investigação, volta ao menu principal.' }]
    },
    {
      title: 'Na investigação',
      items: [
        ...[level1, level2, level3, vacuum, push].flatMap((item) => inMode(item, mode)),
        ...[pushSuccess, pushFail].flatMap((item) => inMode(item, answerMode)),
        ...asRange(effects, mode),
        undoLoss,
        { keys: ['Setas'], action: 'Esquerda e direita trocam a aba em foco no Preparo' }
      ]
    },
    {
      title: 'Só no Ao Vivo',
      // F1 to F8 are not character keys, so the range is the same in every mode
      items: [...asRange(inLive(scenes), 'on'), inLive(cancelScene), ...inMode(inLive(nextTrack), mode)]
    }
  ]
}
