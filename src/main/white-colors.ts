import { colorsOf, nearestName, type ColorName } from '../shared/entity-colors.js'
import { madeOfStretch } from '../shared/workspace/white-model.js'
import { subjectOf, type Library } from '../shared/workspace/pictures.js'
import { mediaOf } from '../shared/made-files.js'
import { referenceFiles } from './clip-input.js'
import type { Studio } from './studio.js'

// The colours of the white model only tell things apart. "The green chair" in the words of a clip came out as a green
// chair, though the picture of the place beside it has a blue one: so no thing is ever named by its colour there.

// How each colour is said. ponytail: Chinese, Japanese and English; the judge of the words asks it of every language.
const SAID: Record<ColorName, string[]> = {
  blue: ['蓝', '藍', '青', 'blue'],
  red: ['红', '紅', '赤', 'red'],
  green: ['绿', '綠', '緑', 'green'],
  orange: ['橙', '橘', 'orange'],
  purple: ['紫', 'purple', 'violet'],
  cyan: ['青', '水色', 'cyan', 'teal', 'turquoise'],
  pink: ['粉', '桃', 'pink'],
  olive: ['橄榄', '橄欖', '黄绿', '黃綠', 'olive'],
  brown: ['棕', '褐', '茶', 'brown'],
  grey: ['灰', 'grey', 'gray'],
  navy: ['蓝', '藍', '藏青', '紺', 'navy'],
  yellow: ['黄', '黃', 'yellow'],
}
export interface Coloured {
  name: string
  color: number
  // Everything that is said of what it really looks like: a chair that is green may be called so.
  looks: string
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// What a thing is called by, without what tells it from others: "chair" of "窗边工位椅子 2" and of "office chair (left)".
function headOf(name: string): { han: string | null; word: string | null } {
  const bare = name.replace(/[(（【[].*$/, '').trim()
  const han = /(\p{Script=Han})[\p{Script=Hiragana}\p{Script=Katakana}]?$/u.exec(
    bare.replace(/[\d\s\p{P}a-zA-Z一二三四五六七八九十]+$/u, '').replace(/[子儿兒]$/u, ''),
  )
  const words = bare.match(/[a-z]{3,}/gi)
  return { han: han?.[1] ?? null, word: words?.at(-1)?.toLowerCase() ?? null }
}

// Each piece of the words that gives a thing the colour it has in the white model as if it were its own.
export function colouredAsInModel(prompt: string, things: Coloured[]): string[] {
  const told = prompt.replace(/\{\{[^}]*\}\}/g, ' ').replace(/"[^"]*"|“[^”]*”|「[^」]*」/g, ' ')
  return [
    ...new Set(
      things.flatMap(({ name, color, looks }) => {
        const { han, word } = headOf(name)
        const said = SAID[nearestName(color)].filter((c) => !looks.toLowerCase().includes(c))
        return said.flatMap((c) => {
          if (/[a-z]/.test(c)) return word ? (told.match(new RegExp(`\\b${c}\\s+(?:[a-z-]+\\s+)?${escape(word)}s?\\b`, 'gi')) ?? []) : []
          // Nothing between them that would make them two things: "red light on the table" is no red table.
          return han ? (told.match(new RegExp(`${c}色?[的の]?[^\\P{Script=Han}在照是为為着了换換作成按到上映光]{0,2}${escape(han)}`, 'gu')) ?? []) : []
        })
      }),
    ),
  ]
}

// The things a clip shows, each with its colour in the white model it is made from; none for a clip without one.
export function thingsColoured(studio: Studio, root: string, library: Library, from: string[]): Coloured[] {
  const stretch = madeOfStretch(from)
  if (!stretch) return []
  const b = studio.bundle(root, stretch.scene)
  const colors = colorsOf(b.scene.entities)
  return Object.entries(b.scene.entities).flatMap(([id, { kind }]) => {
    if (kind === 'character') return []
    const name = b.names[id] ?? id
    const looks = [name, ...library.assets.flatMap((a) => (subjectOf(a) === name ? [a.label] : []))].join(' ')
    return [{ name, color: colors[id]!, looks }]
  })
}

// Said with every clip made from a white model, by the program, since each prompt forgot it in another way.
const MODEL_ONLY = {
  han: (mark: string): string => `${mark}里的颜色只用来分清谁是谁，一概不进成片：人、陈设和道具的颜色和材质都照各自的图和文字。`,
  other: (mark: string): string =>
    `The colours in ${mark} only tell who is who and never come into the film: people, furniture and props have the colours and materials of their own pictures and words.`,
}
export function withModelOnly(input: Record<string, unknown>): Record<string, unknown> {
  const prompt = input['prompt']
  const white = referenceFiles(input).find((r) => mediaOf(r.file) === 'video' && madeOfStretch([r.file]))
  if (typeof prompt !== 'string' || !white) return input
  const said = MODEL_ONLY[/\p{Script=Han}/u.test(prompt) ? 'han' : 'other'](white.mark)
  return prompt.includes(said) ? input : { ...input, prompt: `${prompt.trimEnd()}\n${said}` }
}
