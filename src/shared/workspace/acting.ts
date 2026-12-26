import type { Library } from './pictures.js'
import type { z } from 'zod'
import type { Script, WorkspaceSceneSchema } from './records.js'

// Nobody in a film is without a feeling, being calm is one, and a model that is not told makes one up. So what each
// character does and feels is written for every planned shot, and stands in the words of everything that is generated.

// A scene's summary holds what happens in it, then a numbered line for each shot planned.
export function plannedShots(summary: string): { about: string; shots: string[] } {
  const lines = summary.split('\n').filter((l) => l.trim())
  return { about: lines.filter((l) => !/^\d+\. /.test(l)).join('\n'), shots: lines.filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, '')) }
}

// What is still missing, scene by scene: shots that do not say who is seen, people of whom it is not said what they do
// or feel, and scenes with people but no shots.
export function actingGaps(scenes: Pick<z.infer<typeof WorkspaceSceneSchema>, 'id' | 'title' | 'summary' | 'acting' | 'nobodyIn'>[], script: Script): string[] {
  return scenes.flatMap((s, i) => {
    const { shots } = plannedShots(s.summary)
    const people = script.sections.some((x) => x.sceneId === s.id && x.blocks.some((b) => b.type === 'character'))
    const open = shots.flatMap((_, n) => {
      const played = (s.acting ?? []).filter((a) => a.shot === n + 1)
      if (played.length === 0) return s.nobodyIn?.includes(n + 1) ? [] : [`shot ${n + 1}: who is seen, what they do and feel`]
      return played.flatMap((a) => (['does', 'feels'] as const).filter((k) => !a[k].trim()).map((k) => `shot ${n + 1}: what ${a.name} ${k}`))
    })
    if (shots.length === 0 && people) open.push('no shots are planned yet, so nothing says what anyone does and feels')
    return open.length > 0 ? [`Scene ${i + 1} "${s.title}": ${open.join('; ')}`] : []
  })
}

export interface Feeling {
  name: string
  shot?: number | undefined
  words: string
}

// The words a model is given, whatever the model calls them.
const wordsIn = (input: Record<string, unknown>): string | null => {
  if (typeof input['prompt'] !== 'string' && typeof input['text'] !== 'string') return null
  return Object.values(input)
    .filter((v) => typeof v === 'string')
    .join('\n')
    .replace(/\s+/g, ' ')
}

const isNamed = (name: string, words: string): boolean => {
  const plain = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Chinese and Japanese put no space around a name.
  return (/^[\p{Script=Latin}\s.'-]+$/u.test(name) ? new RegExp(`(?<!\\p{L})${plain}(?!\\p{L})`, 'iu') : new RegExp(plain, 'u')).test(words)
}

// Why something with people in it cannot be generated yet: what someone feels is written nowhere, or not in the words
// the model is given. `whole`: the clip is a whole scene, so every planned shot counts.
export function feelingProblem(
  library: Pick<Library, 'scenes' | 'agents'>,
  clip: { scenes: string[]; people: string[]; absent: string[]; whole: boolean },
  input: Record<string, unknown>,
  feelings: Feeling[] | undefined,
): string | null {
  const words = wordsIn(input)
  if (words === null) return null
  if (!feelings)
    return 'Say in `feelings` what everyone seen or heard in it feels, in the very words of the prompt. A person of whom the prompt does not say it is played by chance; calm is a feeling too. Empty only when nobody is seen or heard.'
  const cast = library.agents.flatMap((a) => (a.boundEntityId ? [a.boundEntityId] : []))
  const people = [...new Set([...clip.people.filter((name) => cast.includes(name)), ...cast.filter((name) => isNamed(name, words))])].filter(
    (name) => !clip.absent.includes(name),
  )
  const scenes = library.scenes.filter((s) => clip.scenes.includes(s.id))
  const unwritten = scenes.flatMap((s) =>
    people.filter((name) => clip.people.includes(name) && !s.acting?.some((a) => a.name === name && a.feels.trim())).map((name) => `${name} in ${s.id}`),
  )
  if (unwritten.length > 0)
    return `The film's plan does not say what they feel: ${unwritten.join(', ')}. It is the director's to write, shot by shot, into the acting of the breakdown; say so in your reply, or pass it on with ask_director, and generate once it is there.`
  const wanted = clip.whole ? scenes.flatMap((s) => (s.acting ?? []).filter((a) => a.feels.trim() && !clip.absent.includes(a.name))) : []
  const missing = [
    ...people.filter((name) => !feelings.some((f) => f.name === name)),
    ...wanted.filter((a) => !feelings.some((f) => f.name === a.name && f.shot === a.shot)).map((a) => `${a.name} in shot ${a.shot} ("${a.feels}")`),
  ]
  if (missing.length > 0)
    return `\`feelings\` leaves out: ${missing.join('; ')}. Write into the prompt what each feels at that moment and what shows it, of what is seen or heard of them there (eyes, brow, mouth, breath, hands, voice; from behind the shoulders, the back and the head), then give those words here. Who is only spoken of, not seen or heard, goes into not_seen.`
  const strange = feelings.filter((f) => !words.includes(f.words.replace(/\s+/g, ' ').trim()))
  if (strange.length > 0)
    return `These words are not in the prompt: ${strange.map((f) => `"${f.words}" (${f.name})`).join('; ')}. \`feelings\` holds pieces of the prompt as they stand in it: write what is felt into the prompt itself.`
  return null
}
