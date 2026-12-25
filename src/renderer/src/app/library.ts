import type { Asset } from '../../../shared/workspace/records.js'
import { isCharacter, isPlace, seenIn } from '../../../shared/workspace/pictures.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { pictured, shownNames, type Workspace } from './workspace.js'

// The kinds the library is laid out by. A picture that shows nobody by name is one of the film's own pictures.
export const LIBRARY_KINDS = ['characters', 'places', 'things', 'pictures', 'videos', 'sounds', 'yours'] as const
export type LibraryKind = (typeof LIBRARY_KINDS)[number]

// One person, place, thing or file of the library, with all its versions, the newest first; none while it waits for
// its picture.
export interface LibraryCard {
  key: string
  kind: LibraryKind
  title: string
  versions: Asset[]
  // Who or what it is, as the user knows them.
  name: string | null
}

const kindOf = (ws: Workspace, a: Asset, name: string | null): LibraryKind =>
  a.media === 'audio' && a.kind !== 'upload' ? 'sounds' : name !== null ? (isCharacter(ws, name) || ws.agents.some((x) => x.template === 'actor' && x.name === name) ? 'characters' : isPlace(ws, name) || a.kind === 'location' ? 'places' : 'things') : a.kind === 'upload' ? 'yours' : a.media === 'video' ? 'videos' : 'pictures'

// The library as cards, those with the newest files first. Pictures of one name are its versions, a voice is a card of
// its own, and files without a name are versions of each other when an agent gave them the same title.
export function libraryCards(ws: Workspace, t: Translate): LibraryCard[] {
  const cards = new Map<string, LibraryCard>()
  for (const a of [...ws.assets].reverse()) {
    const name = pictured(ws, a)
    const kind = kindOf(ws, a, name)
    const title = name === null ? a.label : kind === 'sounds' ? t('asset.voice', { name }) : name
    const key = `${kind}:${kind === 'yours' ? a.id : title}`
    const card = cards.get(key) ?? { key, kind, title, versions: [], name }
    if (a.url || a.kind === 'upload') card.versions.push(a)
    cards.set(key, card)
  }
  return [...cards.values()]
}

// The scenes a card is used in: where its person, place or thing is, and where its files were made for.
// ponytail: a file made before scenes were noted goes by the scene its title names; drop that once no project has any.
export function scenesOf(ws: Workspace, card: LibraryCard, t: Translate): string[] {
  const plain = (text: string): string => text.replace(/\s+/g, '').toLowerCase()
  return ws.scenes.flatMap((scene, i) => {
    const entities = scene.files?.scene.entities ?? {}
    const seen = [...seenIn(ws, scene.id, []), ...Object.values(entities).map((e) => e.name), ...Object.values(shownNames(ws, entities))]
    if (card.name !== null && seen.includes(card.name)) return [scene.id]
    const titled = (a: Asset): boolean => {
      const label = plain(a.label)
      const numbered = plain(t('scene.numbered', { n: i + 1 }))
      const at = label.indexOf(numbered)
      return (at >= 0 && !/\d/.test(label[at + numbered.length] ?? '')) || (scene.title.trim().length > 1 && label.includes(plain(scene.title)))
    }
    return card.versions.some((a) => (a.scenes ? a.scenes.includes(scene.id) : card.name === null && titled(a))) ? [scene.id] : []
  })
}

export const sceneNames = (ws: Workspace, ids: string[], t: Translate): string[] => ws.scenes.flatMap((s, i) => (ids.includes(s.id) ? [sceneLabel(t, i, s.title)] : []))
