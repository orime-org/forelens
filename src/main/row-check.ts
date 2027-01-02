import { existsSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { mediaOf } from '../shared/made-files.js'
import { isCharacter, isPlace, fileOf, picturesOf, readLibrary, subjectOf } from '../shared/workspace/pictures.js'
import type { Step } from '../shared/workspace/records.js'
import { assetOf, madeOutOf, replacedIn } from '../shared/workspace/roots.js'
import { clipSheets, heardIn, spread } from './clip-input.js'
import { loadRecords } from './chat-log.js'
import { filmFiles } from './film-library.js'
import { hash, keptIn, lookedSince, savedAt } from './film-review.js'
import { fileSeconds } from './gateway.js'
import { judgeOpen, told, unjudged, type Judge } from './judging.js'
import { madeFiles } from './made-by.js'
import { lastPointedOut, NOTED, wantedOfFilm } from './pointed-out.js'
import { type Studio, write } from './studio.js'

// Every row of the task table goes the same way: it stands on the list, it is made, somebody who did not make it looks
// whether it is, and only then it is done. Pictures, clips and white models have a review of their own; this is for the
// rest, and for what has to be made again because something it was made from was exchanged.

const ROW_JUDGE = `You judge whether a piece of work on a film is really there. You did not do it, and whoever did it says that it is done. Take nobody's word for it: open every file you are given, and look in the project folder what else there is to it (.forelens/records.json has the plan, the scenes, the assets and which video each scene has; scenes/<id>/scene.json has each scene's set and performance).

You ask four things. Is all of it there that the row names, none of it empty, broken or cut off? Is it what the row says: this scene, this person or thing, this version, length, size and language, and everything else in the row's own words? Does it go with the plan and with the pictures in use as they are now, and not as they were before something was changed? And can whoever comes next go on from it, or is something it needs still missing?

Severe is only what makes the row untrue or the next step go wrong: a part is missing or is another thing, it was made for how the film was before, or it says something else than the plan. In a white-model video people are pillars with a beak in front, plain shapes in flat colours, and that is how it is meant to be: it gives the video model the space, the paths and the camera, and what hands and faces do stands in the prompt. How well it is made was judged by others and is not asked, except for what anybody would see at once and send back. What is heard in a file was written down for you by somebody who listened to it without seeing the picture or knowing what it should be. Nobody here can hear better than that: that somebody still has to listen is no fault of a row, and how it sounds is for the user. Say in "found" what you opened and what you saw in it. Change nothing in the project.`

// The video each scene is seen with, also when it is out of date.
const clipsNow = (root: string): { title: string; file: string }[] =>
  filmFiles(loadRecords(root), true).flatMap(({ title, file }) => (file ? [{ title, file }] : []))

// A row for the video of every scene that was made from something no longer in use; `changed`: files that are about to go
// out of date, with the name of what is exchanged.
export function clipsToRemake(root: string, studio: Pick<Studio, 'text'>, changed?: { files: string[]; name: string }): Step[] {
  const library = readLibrary(loadRecords(root))
  const made = madeFiles(root)
  return clipsNow(root).flatMap(({ title, file }) => {
    const names = changed?.files.includes(file) ? [changed.name] : [...new Set(replacedIn(library, made, file).map((x) => x.name))]
    return names.length > 0 ? [remake(studio, title, names.join('、'), file)] : []
  })
}
export const remake = (studio: Pick<Studio, 'text'>, what: string, because: string, file: string): Step => ({
  title: studio.text('table.remake', { what, because }),
  state: 'todo',
  remakes: file,
})

// Why a row that makes a file again is not done, as far as the program itself can tell; null when it can be looked at.
export function stillOld(root: string, file: string): string | null {
  if (madeFiles(root).some((m) => m.file === file && m.asIs)) return null
  const scene = clipsNow(root).find((c) => c.file === file)
  if (scene) return `the scene "${scene.title}" is still seen with ${file}`
  // A clip is replaced by another one in its scene, and stays in the library as it is.
  if (mediaOf(file) === 'video') return null
  return assetOf(readLibrary(loadRecords(root)), file)?.step === 'ready' ? `${file} is still in use` : null
}

// What is wrong with a row that is said to be done; null once somebody has looked at it and nothing severe is.
export async function rowProblem(
  root: string,
  studio: Studio | undefined,
  row: Step,
  agentId: string,
  judge: Judge,
  signal?: AbortSignal,
): Promise<string | null> {
  const files = row.files ?? []
  const media = files.filter(mediaOf)
  const clips = media.filter((f) => mediaOf(f) === 'video')
  const noted = clips.length > 0 ? await wantedOfFilm(root, judge, signal) : []
  // What the user pointed out after a clip was looked at, mostly in that very clip, nobody has held it against yet.
  const said = lastPointedOut(root)
  if (!row.remakes && media.length > 0 && media.every((f) => lookedSince(root, f, Math.max(savedAt(root, f), clips.includes(f) ? said : 0)))) return null
  const key = studio?.gatewayKey()
  const seen = await Promise.all(
    files.map(async (f) => {
      const media = mediaOf(f)
      if (!studio || (media !== 'video' && media !== 'audio')) return [`- ${f}`]
      const heard = key ? await heardIn(root, studio, f, { key, agentId }).catch(() => null) : null
      const sound = heard ? [`  What is heard in it:\n${heard}`] : []
      if (media === 'audio') return [`- ${f}`, ...sound]
      const seconds = fileSeconds(root, f)
      const moments = spread(
        Array.from({ length: Math.ceil(seconds * 2) }, (_, i) => i / 2),
        27,
      )
      const stem = `renders/looked/${basename(f).replace(/\.\w+$/, '')}-row`
      return [
        `- ${f}, ${seconds.toFixed(2)} s, as pictures:`,
        ...(await clipSheets(root, studio, (at, bytes) => write(root, at, bytes), stem, f, moments)).map((s) => `  - ${s}`),
        ...sound,
      ]
    }),
  )
  const questions = [
    {
      key: hash(row.title, row.remakes ?? '', ...files.map((f) => `${f} ${existsSync(join(root, f)) ? statSync(join(root, f)).mtimeMs : ''}`)),
      text: `The row "${row.title}": it is made, it is what the row says, it goes with the film as it is now, and the next step can go on from it.`,
    },
    ...(noted.length > 0 ? [{ key: hash(...clips, ...noted), text: NOTED(noted) }] : []),
  ]
  const { open, note } = await judgeOpen({
    ...keptIn(root, `work-${hash(row.title)}`, 'work', row.title),
    questions,
    instructions: ROW_JUDGE,
    message: (asked) =>
      [
        ...asked.map((q) => `${q.n}. ${q.text}`),
        '',
        files.length > 0 ? `What was made:\n${seen.flat().join('\n')}` : 'No file was named; find what was made in the project folder.',
        ...(row.remakes
          ? [
              '',
              `This row makes ${row.remakes} again, since something it was made from was exchanged. See that another one stands in its place and shows what is in use now, or that the film has no more need of it.`,
            ]
          : []),
      ].join('\n'),
    judge,
    signal,
  })
  return open.length > 0 ? told(open, note) : null
}

const SAME_JUDGE = `You judge whether the pictures of a film show one thing as it looks now. Its look was settled in a new picture, and pictures that were made before may still show the old one; every clip is made from all of them, and builds the thing now this way and now that. You made none of them. Open the new picture first and write down for yourself, part by part, what is there: every part and how many of it, what divides it, its colour, its material, its shape, what is fixed to it. Then open each picture you are asked about, find the thing in it, also small or at the edge, and hold it against that list, part by part.

Severe is when somebody who sees one after the other would take it for another one: other material or colour, a part too many or missing, another shape. Angle, light, distance, wear and what is hidden or too small to be seen are no fault. A picture that does not show the thing at all holds; say so in found.`

// The pictures in use that show something otherwise than its new base picture does, with what is different. Where they
// come from does not tell: a street was painted with its door in it before the door had a picture.
export async function showingOld(
  root: string,
  name: string,
  base: string,
  judge: Judge,
  signal?: AbortSignal,
): Promise<{ file: string; name: string; found: string }[]> {
  const library = readLibrary(loadRecords(root))
  if (isCharacter(library, name)) return []
  const own = picturesOf(library, name).map((a) => fileOf(a.url!))
  const from = madeOutOf(madeFiles(root), [base])
  const beside = library.assets.flatMap((a) => {
    const of = subjectOf(a)
    if (a.media !== 'image' || a.step !== 'ready' || !a.url || !of || !(isPlace(library, of) || a.state)) return []
    const file = fileOf(a.url)
    return own.includes(file) || from.includes(file) || !existsSync(join(root, file)) ? [] : [{ file, name: of }]
  })
  if (beside.length === 0) return []
  const questions = beside.map(({ file, name: of }) => ({ key: file, text: `${file} (a picture of ${of}): "${name}" in it, part by part, beside ${base}.` }))
  const { open } = await judgeOpen({
    questions,
    known: unjudged('cast', name),
    keep: () => undefined,
    instructions: SAME_JUDGE,
    message: (asked) => [`"${name}" as it looks from now on: ${base}`, '', 'Judge each of these:', ...asked.map((q) => `${q.n}. ${q.text}`)].join('\n'),
    judge: (...given) => judge(...given),
    signal,
  })
  return open.map((q) => ({ ...beside.find((b) => b.file === q.key)!, found: [q.noticed, q.mend].filter(Boolean).join(' ') }))
}
