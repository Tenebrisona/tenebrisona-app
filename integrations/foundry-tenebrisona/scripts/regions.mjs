/** A behavior for the regions of a map: who enters sets off a sound. From version 13 of Foundry on. */
import { make } from './dom.mjs'
import { BOUTS, MODULE_ID, investigatorOf, triggerEvents } from './logic.mjs'

export const TRIGGER = `${MODULE_ID}.trigger`
const ACTIONS = ['scene', 'effect', 'whisper', 'vacuum', 'dialogue']
/** The fields that each action reads. The others hide while it is chosen. */
const FIELDS_OF = { scene: ['scene', 'mythosLevel'], effect: ['effect'], whisper: ['whisper', 'bout'], vacuum: ['active'], dialogue: ['active'] }
const DEPENDENT = [...new Set(Object.values(FIELDS_OF).flat())]
/** Where the names of a field come from. */
const LISTS = { scene: ['scenes'], effect: ['effects'], whisper: ['effects', 'loops'] }

/** Whether a player moves this token, or has its character. */
export const isOfPlayer = (token) => token?.actor?.hasPlayerOwner === true || token?.hasPlayerOwner === true || investigatorOf(token?.actor) !== null

/**
 * Every browser hears the event of a region, and only the Keeper that speaks answers. `speak` sends one event of the
 * bridge, and `warn` tells the Keeper that the session does not have what the trigger names.
 */
export async function handleTrigger(system, event, { isSpeaking, readState, speak, warn }) {
  const token = event.data?.token
  if (!isSpeaking() || !token || (system.playersOnly !== false && !isOfPlayer(token))) return
  const state = readState()
  // Without a session there is nothing to play, as with the maps
  if (!state) return
  const events = triggerEvents(system, investigatorOf(token.actor), state)
  if (events === null) return warn(system)
  for (const one of events) await speak(one)
}

const choicesOf = (prefix, values) => Object.fromEntries(values.map((value) => [value, `TENEBRISONA.${prefix}${value}`]))

function defineTrigger(context) {
  const { RegionBehaviorType } = foundry.data.regionBehaviors
  const { fields } = foundry.data
  const { TOKEN_ENTER, TOKEN_EXIT, TOKEN_TURN_START } = CONST.REGION_EVENTS
  return class TenebrisonaTrigger extends RegionBehaviorType {
    static LOCALIZATION_PREFIXES = ['TENEBRISONA.Trigger', 'BEHAVIOR.TYPES.base']

    static defineSchema() {
      const name = () => new fields.StringField({ required: true, blank: true, initial: '', trim: true })
      return {
        events: this._createEventsField({ events: [TOKEN_ENTER, TOKEN_EXIT, TOKEN_TURN_START], initial: [TOKEN_ENTER] }),
        playersOnly: new fields.BooleanField({ initial: true }),
        action: new fields.StringField({ required: true, blank: false, initial: 'scene', choices: choicesOf('TriggerAction.', ACTIONS) }),
        scene: name(),
        mythosLevel: new fields.StringField({
          required: true, blank: true, initial: '', choices: { 1: 'TENEBRISONA.TriggerLevel.1', 2: 'TENEBRISONA.TriggerLevel.2', 3: 'TENEBRISONA.TriggerLevel.3' }
        }),
        effect: name(),
        whisper: name(),
        bout: new fields.StringField({ required: true, blank: true, initial: '', choices: choicesOf('Bout.', BOUTS) }),
        active: new fields.BooleanField({ initial: true })
      }
    }

    async _handleRegionEvent(event) {
      await handleTrigger(this, event, context)
    }
  }
}

/** Shows only the fields of the chosen action, and suggests the names of the open session. */
export function arrangeFields(root, state) {
  const inputOf = (field) => root.querySelector(`[name="system.${field}"]`)
  const action = inputOf('action')
  if (!action) return
  const arrange = () => {
    for (const field of DEPENDENT) {
      const group = inputOf(field)?.closest('.form-group')
      if (group) group.hidden = !FIELDS_OF[action.value]?.includes(field)
    }
  }
  action.addEventListener('change', arrange)
  arrange()
  for (const [field, lists] of Object.entries(LISTS)) {
    const input = inputOf(field)
    if (!input) continue
    const id = `${input.id || `tenebrisona-${field}`}-names`
    let names = [...root.querySelectorAll('datalist')].find((list) => list.id === id)
    if (!names) {
      names = make('datalist', { id })
      input.setAttribute('list', id)
      input.after(names)
    }
    // Another investigation may be open since the last time
    names.replaceChildren(...lists.flatMap((list) => state?.[list] ?? []).map((item) => make('option', { value: item.name ?? item.title })))
  }
}

function defineSheet({ readState }) {
  const { RegionBehaviorConfig } = foundry.applications.sheets
  return class TenebrisonaTriggerConfig extends RegionBehaviorConfig {
    async _onRender(context, options) {
      await super._onRender(context, options)
      arrangeFields(this.element, readState())
    }
  }
}

/** Call it in `init`. `context` is the one of `handleTrigger`. */
export function registerTrigger(context) {
  if (!((game.release?.generation ?? 0) >= 13) || !CONFIG.RegionBehavior?.dataModels) return
  CONFIG.RegionBehavior.dataModels[TRIGGER] = defineTrigger(context)
  CONFIG.RegionBehavior.typeIcons[TRIGGER] = 'fa-solid fa-masks-theater'
  CONFIG.RegionBehavior.typeLabels[TRIGGER] = `TYPES.RegionBehavior.${TRIGGER}`
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RegionBehavior, MODULE_ID, defineSheet(context), {
    types: [TRIGGER], makeDefault: true, label: 'TENEBRISONA.Trigger.sheet'
  })
}
