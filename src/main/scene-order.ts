import { loadRecords } from './chat-log.js'
import { wrongWith } from './film-review.js'
import { beingJudged, waitingTasks } from './gateway.js'
import { madeFiles } from './made-by.js'
import { planIn } from './plan.js'
import { lackingOf, readRegister } from './register.js'
import { brokenChanges } from './scene-review.js'
import { namesInSet, sceneMark, type Studio } from './studio.js'
import { filesInState, readLibrary, seenIn, speakersIn, statesIn, thingsIn, type Library } from '../shared/workspace/pictures.js'
import { madeOfStretch } from '../shared/workspace/white-model.js'

// The order of the work goes by what a scene is made of, never by its place in the film: a scene waits for the pictures
// and voices of whoever and whatever is in it and for its own white model, and for no other scene.

// The pictures and voices a scene is made from that nobody can use yet. `usable`: whether a file in use holds.
export function lackingIn(library: Library, id: string, inSet: string[], usable: (file: string) => boolean): string[] {
  const people = [...inSet, ...(library.scenes.find((s) => s.id === id)?.acting ?? []).map((a) => a.name)]
  const lacks = (name: string, media: 'image' | 'audio'): string[] =>
    statesIn(library, name, [id])
      .filter((state) => !filesInState(library, name, state, media).some(usable))
      .map((state) => `the ${media === 'image' ? 'picture' : 'voice'} of ${name}${state === null ? '' : ` as "${state}"`}`)
  return [
    ...[...new Set([...seenIn(library, id, people), ...thingsIn(library, [id], people)])].flatMap((name) => lacks(name, 'image')),
    ...speakersIn(library, [id]).flatMap((name) => lacks(name, 'audio')),
  ]
}

// Which scenes can go to their sample now and what each of the others still waits for, with what holds up most of them
// first. `scenes`: those without a clip yet.
export function orderText(scenes: { title: string; lacks: string[]; whiteModel: boolean }[]): string {
  if (scenes.length === 0) return ''
  const ready = scenes.filter((s) => s.lacks.length === 0 && s.whiteModel)
  const waiting = scenes.filter((s) => !ready.includes(s))
  const shared = [...new Set(waiting.flatMap((s) => s.lacks))]
    .map((what) => ({ what, by: waiting.filter((s) => s.lacks.includes(what)).map((s) => s.title) }))
    .filter((x) => x.by.length > 1)
    .sort((a, b) => b.by.length - a.by.length)
  return [
    'What each scene without a clip still waits for. A scene waits for nothing else, and for no other scene.',
    ...(ready.length > 0
      ? [`- Can go to their sample now, side by side: ${ready.map((s) => s.title).join('; ')}. They go before any scene is made again.`]
      : []),
    ...waiting.map((s) => `- ${s.title}: ${[...s.lacks, ...(s.whiteModel ? [] : ['its own white model, built, checked and reviewed'])].join('; ')}.`),
    ...(shared.length > 0
      ? [`More than one of them waits for these, so they come first: ${shared.map((x) => `${x.what} (${x.by.join(', ')})`).join('; ')}.`]
      : []),
    ...(waiting.some((s) => s.lacks.length > 0) ? ['What is not drawn from each other is made all at once. Who is only heard needs no picture.'] : []),
  ].join('\n')
}

// The scenes that have a clip, or whose first one is being made.
export function scenesBegun(root: string): string[] {
  // A stretch cut out of the white model is made from it too, and is no clip.
  const clips = [...madeFiles(root).filter((m) => m.file.startsWith('generated/')), ...waitingTasks(root)]
  return clips.flatMap((m) => madeOfStretch(m.from ?? [])?.scene ?? [])
}

export function sceneOrder(studio: Studio, root: string): string {
  const library = readLibrary(loadRecords(root))
  const judged = beingJudged(root)
  const begun = scenesBegun(root)
  const holds = new Map<string, boolean>()
  const usable = (file: string): boolean => {
    if (!holds.has(file)) holds.set(file, !judged.includes(file) && !wrongWith(root, file))
    return holds.get(file)!
  }
  const plan = planIn(loadRecords(root))
  const register = readRegister(root)
  const order = orderText(
    library.scenes
      .filter((s) => !begun.includes(s.id))
      .map((s) => ({
        title: s.title,
        lacks: lackingIn(library, s.id, namesInSet(studio, root, s.id), usable),
        whiteModel: whiteModelHolds(studio, root, s.id),
      })),
  )
  // Whether a piece is plainly seen shows only when the white model is there, so all of a scene's are told beforehand.
  const unregistered = library.scenes.flatMap((s) => {
    const names = plan.scenes.find((x) => x.title === s.title)?.things?.map((p) => p.name) ?? []
    const lacks = lackingOf(library, register, names, [s.id])
    return lacks.length > 0 ? [`- ${s.title}: ${lacks.join(', ')}`] : []
  })
  return [
    ...(order ? [order] : []),
    ...(unregistered.length > 0
      ? [
          `Not in the register yet, so no clip is made that plainly shows them. The audiovisual agent registers them all at once, from the base pictures:\n${unregistered.join('\n')}`,
        ]
      : []),
  ].join('\n\n')
}

// Reviewed as it is now, which review_scene does only when check_scene has nothing open; the check itself, which takes
// long, is done again by generate. A scene without a set has none.
function whiteModelHolds(studio: Studio, root: string, id: string): boolean {
  try {
    return brokenChanges(root, id, sceneMark(studio.bundle(root, id))) === 0
  } catch {
    return false
  }
}
