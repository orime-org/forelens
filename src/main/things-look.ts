import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { THINGS } from '../shared/review.js'
import type { Library } from '../shared/workspace/pictures.js'
import { clipSheets, spread } from './clip-input.js'
import { loadRecords } from './chat-log.js'
import { filmFiles } from './film-library.js'
import { fileSeconds } from './gateway.js'
import { thingsWay, type Owned } from './owners.js'
import { planIn } from './plan.js'
import { plainlySeen, readRegister, registerText } from './register.js'
import type { Studio } from './studio.js'

// What the one who has the places, things and sounds is given to hold a clip or picture against: the register with the
// single picture of every piece, and every other finished scene in which the same place or thing is seen. Side by side a
// chair of another colour shows at once; in a clip by itself it is a chair.

// What was heard in a clip, kept beside its pictures, so that another scene of the place can be held against it.
export const heardFile = (file: string): string => `renders/looked/${basename(file).replace(/\.\w+$/, '')}-heard.txt`

// The other scenes of the film that have a clip, and the place or something of these names in them.
export function scenesSharing(root: string, scenes: string[], names: string[]): { title: string; file: string; shared: string[] }[] {
  const records = loadRecords(root)
  const plan = planIn(records)
  return filmFiles(records).flatMap(({ id, title, file }, i) => {
    const s = plan.scenes[i]
    if (!file || !s || scenes.includes(id) || !existsSync(join(root, file))) return []
    const shared = [...new Set([s.place, ...(s.things ?? []).map((p) => p.name)])].filter((n) => n && names.includes(n))
    return shared.length > 0 ? [{ title, file, shared }] : []
  })
}

export async function ofThings(
  root: string,
  studio: Studio,
  keep: (file: string, bytes: Uint8Array) => string,
  library: Library,
  made: { shows?: string | undefined; scenes: string[]; from: string[] },
  media: string,
): Promise<{ own: Owned; pictures: string[]; given: string[] }> {
  const film = planIn(loadRecords(root))
  const here = film.scenes.filter((_, i) => made.scenes.includes(library.scenes[i]?.id ?? ''))
  const places = media === 'video' ? [...new Set(here.flatMap((s) => s.place || []))] : []
  const seen = media === 'video' ? await plainlySeen(studio, root, made.from) : []
  const names = made.shows
    ? [made.shows, ...film.scenes.flatMap((s) => (s.place === made.shows ? (s.things ?? []).map((p) => p.name) : []))]
    : [...places, ...seen]
  const pieces = readRegister(root).pieces.filter((p) => names.includes(p.name) && existsSync(join(root, p.picture)))
  const about = [thingsWay(film), registerText(root, names)].filter(Boolean).join('\n\n')
  const pictures: string[] = []
  const given = pieces.map((p) => `${p.picture}: ${p.name}${p.state ? ` as "${p.state}"` : ''} alone, cut out of ${p.from}`)
  if (media !== 'video') return { own: { name: THINGS, about, of: 'picture' }, pictures, given }
  // ponytail: a thing in many scenes brings a sheet of each; nine pictures a scene, so that all of them can be opened.
  for (const { title, file, shared } of scenesSharing(root, made.scenes, names)) {
    const last = Math.max(0, fileSeconds(root, file) - 0.1)
    const moments = spread([...new Set(Array.from({ length: 9 }, (_, n) => Math.round(((last * n) / 8) * 100) / 100))], 9)
    const sheets = await clipSheets(root, studio, keep, `renders/looked/${basename(file).replace(/\.\w+$/, '')}-same`, file, moments)
    pictures.push(...sheets.map((p) => `${p}: not this clip but the finished scene "${title}", with the same ${shared.join(', ')}`))
    const heard = heardFile(file)
    if (places.some((x) => shared.includes(x)) && existsSync(join(root, heard)))
      given.push(`What is heard in the finished scene "${title}", in the same place: ${readFileSync(join(root, heard), 'utf8').replace(/\s+/g, ' ')}`)
  }
  const also = [...new Set(pieces.filter((p) => seen.includes(p.name)).map((p) => p.name))].map((name) => {
    const own = pieces.filter((p) => p.name === name)
    return `${name}: name its colour, material, shape and size in every shot it is seen in, and then the same in each of the other scenes it is seen in. Each time they are those of the register, ${own.map((p) => `${p.state ? `as "${p.state}": ` : ''}${p.colour}; ${p.material}; ${p.size}`).join(' / ')}, and of its single picture, ${own.map((p) => p.picture).join(', ')}.`
  })
  return { own: { name: THINGS, about, of: 'clip', also }, pictures, given }
}
