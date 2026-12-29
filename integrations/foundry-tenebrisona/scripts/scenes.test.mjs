import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { make } from './dom.mjs'
import { addSceneFields } from './scenes.mjs'
import { createPage, session, text } from './fake-dom.test.helper.mjs'

const NAME = '[name="flags.tenebrisona-vtt.sceneName"]'
beforeEach(() => {
  vi.stubGlobal('document', createPage())
  vi.stubGlobal('game', { user: { isGM: true } })
})
afterEach(() => vi.unstubAllGlobals())

/** As in the ambience tab of version 13: the playlist is inside a fieldset. */
function show(sceneName, scenes, isInFieldset = true) {
  const playlist = make('div', { class: 'form-group' }, make('select', { name: 'playlist' }))
  const tab = make('div', { class: 'tab' }, isInFieldset ? make('fieldset', { class: 'sound' }, playlist) : playlist, make('fieldset', { class: 'weather' }))
  const form = make('form', {}, tab)
  const app = { id: 'x', document: { flags: { 'tenebrisona-vtt': { sceneName, mythosLevel: '3' } } } }
  addSceneFields(app, form, { text, scenes })
  addSceneFields(app, form, { text, scenes })
  return { form, tab }
}

it('comes after the fieldset of the playlist, and never inside it', () => {
  const classes = ({ tab }) => tab.children.map((node) => node.className)
  expect(classes(show('', []))).toEqual(['sound', 'tenebrisona-scene', 'weather'])
  expect(classes(show('', [], false))).toEqual(['form-group', 'tenebrisona-scene', 'weather'])
  expect(show('', []).form.querySelector('fieldset fieldset')).toBeNull()
})

it('lists the scenes of the session, and always saves one name', () => {
  const { form } = show('porao', session().scenes)
  const fields = () => form.querySelectorAll(NAME)
  expect(fields().map((node) => [node.tagName, node.value])).toEqual([['SELECT', 'Porão']])
  const [select, input] = fields()[0].parentElement.children
  expect(select.options.map((option) => option.textContent)).toEqual(['Scene.none', 'Porão', 'Rua', 'Scene.byHand'])
  select.value = ' '
  select.fire('change')
  expect(fields()).toEqual([input])
  // It only becomes invisible, so the window keeps its height
  expect([input.hidden, input.style.visibility, input.disabled]).toEqual([false, 'visible', false])
})

it('keeps a name that the session does not have, and takes any while there is none', () => {
  const values = (scenes) => show('Antiga', scenes).form.querySelectorAll(NAME).map((node) => [node.tagName, node.value])
  expect(values(session().scenes)).toEqual([['INPUT', 'Antiga']])
  expect(values([])).toEqual([['INPUT', 'Antiga']])
})
