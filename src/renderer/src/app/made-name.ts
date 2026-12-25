import { madeOf, mediaOf } from '../../../shared/made-files.js'
import type { Translate } from '../i18n.js'

// What a file is called on screen.
export function madeName(t: Translate, path: string): string {
  if (!mediaOf(path)) return path.slice(path.lastIndexOf('/') + 1)
  const { kind, title } = madeOf(path)
  return kind === mediaOf(path) ? title! : [t(`made.${kind}`), title].filter(Boolean).join(' · ')
}
