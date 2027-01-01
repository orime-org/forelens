import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { RegisterSchema, registerLines, type Register, type RegisteredPiece } from '../shared/register.js'
import { fileOf, stateOf, statesIn, subjectOf, type Library } from '../shared/workspace/pictures.js'
import { madeOfStretch } from '../shared/workspace/white-model.js'
import { countShots } from './counting.js'
import type { Studio } from './studio.js'

const registerFile = (root: string): string => join(root, '.forelens', 'register.json')
export function readRegister(root: string): Register {
  try {
    return RegisterSchema.parse(JSON.parse(readFileSync(registerFile(root), 'utf8')))
  } catch {
    return { pieces: [], places: [] } // nobody has registered anything
  }
}
export function keepRegister(root: string, register: Register): void {
  const file = registerFile(root)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.part`, JSON.stringify(register, null, 1))
  renameSync(`${file}.part`, file)
}

// The register as an agent or a judge is given it; `names`: only of these pieces and places.
export function registerText(root: string, names?: string[]): string {
  const lines = registerLines(readRegister(root), names)
  return lines.length > 0
    ? `The register, what each piece looks like on its base picture and what each place is lit by and sounds like:\n${lines.map((l) => `- ${l}`).join('\n')}`
    : ''
}

// What was read from a picture that is not in use any more says nothing of how the piece looks now.
const standing = (library: Library, piece: RegisteredPiece): boolean => {
  const of = library.assets.find((a) => a.url && fileOf(a.url) === piece.from)
  return !of || subjectOf(of) === null || of.step === 'ready'
}
export const registeredIn = (library: Library, register: Register, name: string, state: string | null): boolean =>
  register.pieces.some((p) => p.name === name && (p.state ?? null) === state && standing(library, p))

// Which of these pieces nobody has registered, each in the states it is in in these scenes. One that differs only in
// where it is or how it is turned looks as it did before.
export const lackingOf = (library: Library, register: Register, names: string[], scenes: string[]): string[] => [
  ...new Set(
    names.flatMap((name) =>
      statesIn(library, name, scenes).flatMap((state) => {
        const planned = state === null ? undefined : stateOf(library, name, state)
        const as = planned?.pictured === false ? (planned.of ?? null) : state
        return registeredIn(library, register, name, as) ? [] : [as === null ? name : `${name} as "${as}"`]
      }),
    ),
  ),
]

// From a two-hundredth of the picture on, somebody watching sees what colour and shape it has.
const PLAINLY = 1 / 200
// What is plainly seen in a clip made from this stretch of the white model.
export async function plainlySeen(studio: Studio, root: string, from: string[]): Promise<string[]> {
  const stretch = madeOfStretch(from)
  if (!stretch) return []
  const shots = await countShots(studio, root, stretch.scene, studio.bundle(root, stretch.scene), PLAINLY)
  return [...new Set((shots ?? []).filter((s) => s.from < stretch.to && s.to > stretch.from).flatMap((s) => [...s.seen, ...s.unbuilt].map((p) => p.name)))]
}
