import { t } from '../../shared/i18n'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { SessionShortcut, Shortcut } from '../../shared/shortcuts'
import type { ShortcutMode } from '../../shared/types/settings.types'

export interface ShortcutGroup {
  /** Where the keys work. */
  title: string
  /** `keys` are shown one by one, in this order. */
  items: Shortcut[]
}

const { cancelScene, chaseCleared, chaseCloser, chaseFailed, chaseFarther, chaseStart, dialogue, dossier, effects, go, level1, level2, level3, nextTrack, push, pushFail, pushSuccess, scenes, undoLoss, vacuum } = SESSION_SHORTCUTS

/** Without the keys that the mode turned off, and without the line that lost all of them. */
function inMode({ keys, actionKey }: SessionShortcut, mode: ShortcutMode): Shortcut[] {
  const labels = keys.flatMap((key) => keyLabel(key, mode) ?? [])
  return labels.length > 0 ? [{ keys: labels, action: t(actionKey as 'shortcuts.level1') }] : []
}
/** A long row of keys fits in one: "1 a 9". */
const asRange = ({ keys, actionKey }: SessionShortcut, mode: ShortcutMode): Shortcut[] =>
  inMode({ keys: [keys[0]], actionKey }, mode).map((item) => (
    { keys: [t('shortcuts.range', { first: item.keys[0], last: keys[keys.length - 1] })], action: item.action }
  ))

export function shortcutGroups(mode: ShortcutMode): ShortcutGroup[] {
  // R is already down when they answer, so Alt is not asked of them
  const answerMode = mode === 'alt' ? 'on' : mode
  return [
    {
      title: t('shortcuts.groupEverywhere'),
      items: [{ keys: ['Esc'], action: t('shortcuts.escape') }]
    },
    {
      title: t('shortcuts.groupLibrary'),
      items: [
        { keys: [t('shortcuts.arrowKeys')], action: t('shortcuts.libraryArrows') },
        { keys: ['Page Up', 'Page Down'], action: t('shortcuts.libraryPage') },
        { keys: ['Home', 'End'], action: t('shortcuts.libraryEnds') }
      ]
    },
    {
      title: t('shortcuts.groupInvestigation'),
      items: [
        ...[level1, level2, level3, vacuum, dialogue, push].flatMap((item) => inMode(item, mode)),
        ...[pushSuccess, pushFail].flatMap((item) => inMode(item, answerMode)),
        ...[chaseStart, chaseCloser, chaseFarther, chaseFailed, chaseCleared].flatMap((item) => inMode(item, mode)),
        ...asRange(effects, mode),
        ...inMode(undoLoss, 'on'),
        { keys: [t('shortcuts.arrowKeys')], action: t('shortcuts.arrows') }
      ]
    },
    {
      title: t('shortcuts.groupLive'),
      // F1 to F9 are not character keys, so the range is the same in every mode
      items: [...asRange(scenes, 'on'), ...inMode(go, mode), ...inMode(cancelScene, 'on'), ...inMode(nextTrack, mode), ...inMode(dossier, mode)]
    }
  ]
}
