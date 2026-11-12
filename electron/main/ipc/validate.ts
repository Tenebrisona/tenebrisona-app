/** Checks for data that arrives from the renderer, which is not trusted. */

export function asRecord(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object`)
  }
  return value as Record<string, unknown>
}

export function asId(value: unknown, name = 'id'): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    throw new TypeError(`${name} must be a positive integer`)
  }
  return value as number
}

/** Different ids, up to `max` of them. */
export function asIds(value: unknown, name: string, max: number): number[] {
  if (!Array.isArray(value) || value.length > max) throw new TypeError(`${name} must be a list with up to ${max} ids`)
  return [...new Set(value.map((id) => asId(id, name)))]
}

export function asNumber(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) {
    throw new TypeError(`${name} must be a number from ${min} to ${max}`)
  }
  return value
}

export function asInteger(value: unknown, name: string, min: number, max: number): number {
  if (!Number.isInteger(value)) throw new TypeError(`${name} must be an integer`)
  return asNumber(value, name, min, max)
}

export function asText(value: unknown, name: string, maxLength = 200): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text === '' || text.length > maxLength) {
    throw new TypeError(`${name} must be a text with 1 to ${maxLength} characters`)
  }
  return text
}

/** Like `asText`, for optional fields: an empty text is valid. */
export function asOptionalText(value: unknown, name: string, maxLength = 200): string {
  const text = typeof value === 'string' ? value.trim() : null
  if (text === null || text.length > maxLength) {
    throw new TypeError(`${name} must be a text with up to ${maxLength} characters`)
  }
  return text
}

/** Raw bytes, up to `max` of them. */
export function asBytes(value: unknown, name: string, max: number): ArrayBuffer {
  if (!(value instanceof ArrayBuffer) || value.byteLength > max) throw new TypeError(`${name} must be up to ${max} bytes`)
  return value
}

export function asBoolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') throw new TypeError(`${name} must be true or false`)
  return value
}

/** 0 or 1, as SQLite keeps it. */
export function asFlag(value: unknown, name: string): 0 | 1 {
  return asInteger(value, name, 0, 1) as 0 | 1
}

export function asOneOf<const T extends string>(value: unknown, name: string, options: readonly T[]): T {
  if (!options.includes(value as T)) throw new TypeError(`${name} must be one of: ${options.join(', ')}`)
  return value as T
}

/** Below it, systems ask for special permission. */
export const MIN_PORT = 1024

export const asPort = (value: unknown, name: string): number => asInteger(value, name, MIN_PORT, 65_535)

/** A list with up to `max` items, each one still to be checked. */
export function asList(value: unknown, name: string, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new TypeError(`${name} must be a list with up to ${max} items`)
  return value
}
