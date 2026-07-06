import { afterEach, describe, expect, expectTypeOf, it } from 'vitest'
import { LOCALES, MESSAGES, formatNumber, setLocale, subscribeLocale, t } from './index'
import type { MessageKey } from './index'

afterEach(() => setLocale('pt-BR'))

const flatten = (messages: object): Map<string, string> =>
  new Map(Object.entries(messages).flatMap(([namespace, texts]) =>
    Object.entries(texts as Record<string, string>).map(([name, text]): [string, string] => [`${namespace}.${name}`, text])))
const paramsOf = (text: string) => [...new Set(text.match(/\{\w+\}/g))].sort()

describe.each(LOCALES)('%s', (locale) => {
  const base = flatten(MESSAGES['pt-BR'])
  const messages = flatten(MESSAGES[locale])

  it('has the keys of the base, and no other', () => {
    expect([...messages.keys()].sort()).toEqual([...base.keys()].sort())
  })

  it('has no empty text', () => {
    expect([...messages].filter(([, text]) => text.trim() === '')).toEqual([])
  })

  it('uses the same parameters', () => {
    const different = [...messages].filter(([key, text]) => String(paramsOf(text)) !== String(paramsOf(base.get(key) ?? '')))
    expect(different).toEqual([])
  })

  it('has both forms of each plural', () => {
    const forms = [...messages.keys()].filter((key) => /_(one|other)$/.test(key))
    const other = (key: string) => (key.endsWith('_one') ? key.replace(/_one$/, '_other') : key.replace(/_other$/, '_one'))
    expect(forms.filter((key) => !messages.has(other(key)))).toEqual([])
  })
})

it('answers in the current language, and tells who listens', () => {
  let changes = 0
  const unsubscribe = subscribeLocale(() => changes++)
  expect(t('common.stopAll')).toBe('Parar tudo')
  setLocale('en-US')
  setLocale('en-US')
  expect(t('common.stopAll')).toBe('Stop everything')
  expect(formatNumber(1234.5)).toBe('1,234.5')
  unsubscribe()
  setLocale('pt-BR')
  expect(changes).toBe(1)
  expect(formatNumber(1234.5)).toBe('1.234,5')
})

it('knows its keys', () => {
  expectTypeOf<'common.cancel'>().toExtend<MessageKey>()
  expectTypeOf<'common.nothing'>().not.toExtend<MessageKey>()
})
