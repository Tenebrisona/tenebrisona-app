/** The keys of the Keeper, in the controls of Foundry, where each one can be changed. */

/**
 * The same keys as the shortcuts of the app outside its window, so that each one does the same whoever answers it.
 * Foundry and CoC7 do not use Alt and Shift together, and Ctrl with Alt writes letters in the keyboards of Brazil.
 */
const MODIFIERS = ['Alt', 'Shift']
const KEYS = {
  panel: 'KeyK', dialogue: 'KeyL', mythos1: 'KeyQ', mythos2: 'KeyW', mythos3: 'KeyE', vacuum: 'KeyV', push: 'KeyR', sting: 'KeyX', stop: 'Digit0'
}

/** What each key asks for, in this state of the session. */
export function eventOfKey(action, state) {
  switch (action) {
    case 'dialogue': return { type: 'submix.dialogue', active: !state?.submix.dialogueMode }
    case 'mythos1': case 'mythos2': case 'mythos3': return { type: 'mythos.level', level: Number(action.at(-1)) }
    case 'vacuum': return { type: 'mythos.vacuum', active: !state?.isVacuum }
    // The same key holds the tension and gives it up
    case 'push': return state?.isPushing ? { type: 'roll.push_end', result: null } : { type: 'roll.push_start' }
    case 'sting': return { type: 'scene.sting' }
    case 'stop': return { type: 'audio.stop_all' }
    default: return null
  }
}

/** Call it in `init`: later, Foundry refuses. */
export function registerKeys(moduleId, { perform, readState, togglePanel }) {
  for (const [action, key] of Object.entries(KEYS)) {
    game.keybindings.register(moduleId, action, {
      name: `TENEBRISONA.Keys.${action}`,
      editable: [{ key, modifiers: MODIFIERS }],
      restricted: true,
      onDown: () => {
        const event = eventOfKey(action, readState())
        if (event) void perform(event)
        else togglePanel()
        return true
      }
    })
  }
}
