import { madeOf, mediaOf, titleOf, type MadeFile } from '../../../shared/made-files.js'
import type { Annotation, Asset } from '../../../shared/workspace/records.js'
import { fileOf, isCharacter, isPlace, seenIn } from '../../../shared/workspace/pictures.js'
import { madeName } from './made-name.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { pictured, sceneVersions, type Workspace } from './workspace.js'
import { shownNames } from './crew.js'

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
  a.media === 'audio' && a.kind !== 'upload'
    ? 'sounds'
    : name !== null
      ? isCharacter(ws, name) || ws.agents.some((x) => x.template === 'actor' && x.name === name)
        ? 'characters'
        : isPlace(ws, name) || a.kind === 'location'
          ? 'places'
          : 'things'
      : a.kind === 'upload'
        ? 'yours'
        : a.media === 'video'
          ? 'videos'
          : 'pictures'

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

export const sceneNames = (ws: Workspace, ids: string[], t: Translate): string[] =>
  ws.scenes.flatMap((s, i) => (ids.includes(s.id) ? [sceneLabel(t, i, s.title)] : []))

// One thing made for a scene. `versionId`: a version of the scene that is no file of the project, as in the sample.
export interface SceneResult {
  file: MadeFile
  title: string
  notes: number
  versionId?: string
}

// What was made for one scene, by kind and the newest first, what is being made for it, and the notes on it all. The
// pictures an agent only took to check its own work are not among them.
export function resultsOf(
  ws: Workspace,
  files: MadeFile[],
  sceneId: string,
  t: Translate,
): { groups: { kind: 'video' | 'white' | 'image' | 'audio'; results: SceneResult[] }[]; running: string[]; notes: Annotation[] } {
  const inFolder = (url: string | null): string | null => (url?.startsWith('forelens-file:') ? fileOf(url).normalize() : null)
  const assets = new Map(ws.assets.flatMap((a) => (inFolder(a.url) ? [[inFolder(a.url)!, a] as const] : [])))
  const versions = sceneVersions(ws, sceneId)
  const versionOf = new Map(versions.flatMap((g) => (inFolder(g.videoUrl) ? [[inFolder(g.videoUrl)!, g] as const] : [])))
  const heard = new Set(ws.scenes.find((s) => s.id === sceneId)?.files?.scene.sounds.flatMap((s) => (s.file ? [`audio/${s.file}`] : [])))
  const madeHere = (f: MadeFile): boolean => {
    const path = f.path.normalize()
    const asset = assets.get(path)
    const { kind, scene } = madeOf(f.path)
    if (versionOf.has(path) || heard.has(path)) return true
    if (path.startsWith('renders/') && !asset && !['white', 'depth', 'real', 'code'].includes(kind)) return false
    if (asset?.scenes) return asset.scenes.includes(sceneId)
    if (scene) return scene === sceneId
    const from = (f.from ?? []).flatMap((file) => madeOf(file).scene ?? [])
    if (from.length > 0) return from.includes(sceneId)
    const label = asset?.label ?? titleOf(f.path)
    return scenesOf(ws, { key: '', kind: 'pictures', title: label, name: null, versions: [asset ?? ({ label } as Asset)] }, t).includes(sceneId)
  }
  const numbered = (version: number): string => t('filmExport.version', { version })
  const notedOn = (path: string): Annotation[] =>
    ws.annotations.filter((a) =>
      a.on.kind === 'file' ? a.on.path.normalize() === path.normalize() : a.on.kind === 'image' && a.on.assetId === assets.get(path.normalize())?.id,
    )
  const made = files
    .filter((f) => !['model', null].includes(mediaOf(f.path)) && madeHere(f))
    .map((file): SceneResult => {
      const version = versionOf.get(file.path.normalize())
      const title = assets.get(file.path.normalize())?.label ?? madeName(t, file.path)
      return {
        file,
        title: version ? `${numbered(version.version)}${madeOf(file.path).kind === 'real' ? '' : ` · ${title}`}` : title,
        notes: notedOn(file.path).length,
      }
    })
  const without = versions
    .filter((g) => !inFolder(g.videoUrl))
    .map((g): SceneResult => ({
      file: { path: g.videoUrl!, url: g.videoUrl!, at: 0 },
      title: numbered(g.version),
      notes: ws.annotations.filter((a) => a.on.kind === 'picture' && a.on.generationId === g.id).length,
      versionId: g.id,
    }))
  const kindOfResult = ({ file }: SceneResult): 'video' | 'white' | 'image' | 'audio' => {
    const { kind } = madeOf(file.path)
    return kind === 'white' || kind === 'depth' ? 'white' : ((mediaOf(file.path) ?? 'video') as 'video' | 'image' | 'audio')
  }
  const all = [...made, ...without]
  const paths = new Set(made.map((r) => r.file.path.normalize()))
  return {
    groups: (['video', 'white', 'image', 'audio'] as const)
      .map((kind) => ({ kind, results: all.filter((r) => kindOfResult(r) === kind) }))
      .filter((g) => g.results.length > 0),
    running: ws.messages.flatMap((m) => (m.job?.scenes?.includes(sceneId) ? [m.job.title] : [])),
    notes: ws.annotations.filter(
      ({ on }) =>
        ('sceneId' in on && on.sceneId === sceneId) ||
        (on.kind === 'file' && paths.has(on.path.normalize())) ||
        (on.kind === 'image' && made.some((r) => assets.get(r.file.path.normalize())?.id === on.assetId)),
    ),
  }
}
