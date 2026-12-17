import { IntlMessageFormat, type PrimitiveType } from 'intl-messageformat'

export type Translate = (key: string, values?: Record<string, PrimitiveType>) => string

// The words of one language from its catalog, an error for a key it lacks.
export function translatorOf(catalog: Record<string, string>, locale: string): Translate {
  return (key, values) => {
    const message = catalog[key]
    if (message === undefined) throw new Error(`missing message ${key} in ${locale}`)
    return new IntlMessageFormat(message, locale).format(values) as string
  }
}
