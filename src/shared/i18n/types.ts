import type { ptBR } from './pt-BR/index.js'

type Base = typeof ptBR

/** The same keys, each one with any text. */
export type MessagesLike<T> = { readonly [K in keyof T]: string }
export type Messages = { readonly [N in keyof Base]: MessagesLike<Base[N]> }

export type MessageKey = { [N in keyof Base & string]: `${N}.${keyof Base[N] & string}` }[keyof Base & string]

type TextOf<K extends string> = K extends `${infer N}.${infer Rest}`
  ? N extends keyof Base ? (Rest extends keyof Base[N] ? Base[N][Rest] : never) : never
  : never

type ParamNames<T> = T extends `${string}{${infer Name}}${infer Rest}` ? Name | ParamNames<Rest> : never

/** What the text of a key asks for: `{name}` in the base makes `name` required. */
export type ParamsOf<K extends string> = Record<ParamNames<TextOf<K>>, string | number>

/** `x.hours` for a pair of keys `x.hours_one` and `x.hours_other`. */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer Stem}_other` ? Stem : never) : never
export type PluralParamsOf<K extends string> = Omit<ParamsOf<`${K}_other`>, 'count'>

/** No second argument when the text has no parameters. */
export type Args<P> = keyof P extends never ? [] : [params: P]
