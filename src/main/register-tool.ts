import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { mediaOf } from '../shared/made-files.js'
import { PieceSchema, type RegisteredPiece } from '../shared/register.js'
import { fileOf, readLibrary, stateOf, subjectOf } from '../shared/workspace/pictures.js'
import type { Tool } from './agent-tools.js'
import { loadRecords } from './chat-log.js'
import { wrongWith } from './film-review.js'
import { beingJudged } from './gateway.js'
import { planIn } from './plan.js'
import { keepRegister, lackingOf, readRegister } from './register.js'
import { tool, type Keep } from './studio.js'

const Share = z.number().min(0).max(1)
const ArgsSchema = z.object({
  place: z
    .object({
      name: z.string().min(1).describe('Named exactly as in the plan'),
      light: z.string().min(1).describe('Where its light comes from, how warm, how bright and how hard, as on its base picture'),
      ambience: z
        .string()
        .min(1)
        .describe('What is heard there when nobody speaks or does anything, the same in every scene, such as "a fridge hums; rain far off on glass"'),
    })
    .optional(),
  from: z.string().optional().describe('The picture the pieces are read from: the base picture of the place, of the thing, or of the state they are in'),
  pieces: z
    .array(
      PieceSchema.omit({ from: true, picture: true }).extend({
        name: PieceSchema.shape.name.describe("Named exactly as in the film's list of things"),
        state: PieceSchema.shape.state.describe('A state the plan names; left out, as on its base picture'),
        colour: PieceSchema.shape.colour.describe(
          'As anybody would call it who sees this picture, part by part where it has several: "deep blue cloth, walnut brown legs". Never its colour in the white model',
        ),
        material: PieceSchema.shape.material.describe('What it is made of and its surface: "woven cloth, matt; oiled walnut"'),
        size: PieceSchema.shape.size.describe('In metres, as it is built, and beside what: "0.5 wide, 0.9 high, its seat as high as a knee"'),
        box: z
          .object({ x: Share, y: Share, width: Share, height: Share })
          .describe('Where it is on the picture, as shares of its width and height from the top left corner, with all of the piece in it and little else'),
      }),
    )
    .default([]),
})

// Fills the register. ForeLens itself cuts the single picture of each piece out of the one it is read from, so that
// every piece has one and none was drawn anew for it.
export function registerTool(root: string, keep: Keep): Tool {
  return tool(
    'register',
    "Writes into the film's register what each piece of a place, and each thing, looks like on its base picture, and what a place is lit by and sounds like. Give every piece that is on the picture in one call, each with the part of the picture that shows it: ForeLens cuts that part out as its single picture; for a wall, a floor or a sky a plain stretch of it is enough. Open the single pictures that come back: one that shows half of the piece, or something else, you give again. A piece given again takes the place of what stood there. Every prompt is written from the register, every judge holds the clip against it, and no clip is made of what is plainly seen in it and not registered.",
    ArgsSchema,
    async ({ place, from, pieces }) => {
      const records = loadRecords(root)
      const library = readLibrary(records)
      const plan = planIn(records)
      if (!place && pieces.length === 0) throw new Error('say what to register: a place, pieces, or both')
      if (place && !plan.scenes.some((s) => s.place === place.name))
        throw new Error(`there is no place "${place.name}" in the plan; it has: ${[...new Set(plan.scenes.map((s) => s.place).filter(Boolean))].join(', ')}`)
      const listed = new Set([
        ...plan.scenes.flatMap((s) => (s.things ?? []).map((p) => p.name)),
        ...library.assets.flatMap((a) => (a.media === 'image' ? (subjectOf(a) ?? []) : [])),
      ])
      const strange = pieces.filter((p) => !listed.has(p.name)).map((p) => p.name)
      if (strange.length > 0)
        throw new Error(`not in the film's list of things: ${strange.join(', ')}. Name each as it stands there; what is missing on it the director adds.`)
      const unplanned = pieces.filter((p) => p.state && !stateOf(library, p.name, p.state)).map((p) => `${p.name} as "${p.state!}"`)
      if (unplanned.length > 0) throw new Error(`the plan has no such state: ${unplanned.join(', ')}`)
      const register = readRegister(root)
      if (place) register.places = [...register.places.filter((x) => x.name !== place.name), place]
      const cut: string[] = []
      if (pieces.length > 0) {
        const file = from?.replace(/^\.?\//, '') ?? ''
        if (mediaOf(file) !== 'image' || !existsSync(join(root, file))) throw new Error('say in `from` which picture of the project these pieces are read from')
        const of = library.assets.find((a) => a.url && fileOf(a.url) === file)
        if (of && subjectOf(of) !== null && of.step !== 'ready')
          throw new Error(`${file} is not in use; put it in use first, or read them from the one that is`)
        if (beingJudged(root).includes(file)) throw new Error(`somebody is still looking at ${file}; register its pieces once their report is there`)
        const wrong = wrongWith(root, file)
        if (wrong) throw new Error(`this is still wrong in ${file}, so nothing is read from it yet:\n${wrong}`)
        const { nativeImage } = await import('electron')
        const whole = nativeImage.createFromPath(join(root, file))
        const { width, height } = whole.getSize()
        for (const { box, ...piece } of pieces) {
          const part = {
            x: Math.round(box.x * width),
            y: Math.round(box.y * height),
            width: Math.round(Math.min(box.width, 1 - box.x) * width),
            height: Math.round(Math.min(box.height, 1 - box.y) * height),
          }
          if (part.width < 24 || part.height < 24)
            throw new Error(`${piece.name}: that part is ${part.width}x${part.height} pixels, and shows nothing; give all of the piece`)
          const mark = createHash('sha256')
            .update(JSON.stringify([file, part]))
            .digest('hex')
            .slice(0, 8)
          const called = `${piece.name}${piece.state ? `-${piece.state}` : ''}`.replace(/[^\p{L}\p{N}]+/gu, '-')
          const picture = keep(`renders/register/${called}-${mark}.jpg`, whole.crop(part).toJPEG(92), [file])
          cut.push(`- ${piece.name}${piece.state ? ` as "${piece.state}"` : ''}: ${picture}`)
          register.pieces = [
            ...register.pieces.filter((p) => p.name !== piece.name || p.state !== piece.state),
            { ...piece, ...(piece.state ? { state: piece.state } : {}), from: file, picture },
          ] as RegisteredPiece[]
        }
      }
      keepRegister(root, register)
      const scenes = plan.scenes.filter((s) => s.things?.some((p) => pieces.some((x) => x.name === p.name)) || s.place === place?.name)
      const ids = library.scenes.filter((s) => scenes.some((x) => x.title === s.title)).map((s) => s.id)
      const missing = lackingOf(
        library,
        register,
        scenes.flatMap((s) => (s.things ?? []).map((p) => p.name)),
        ids,
      )
      return [
        'Registered.',
        ...(cut.length > 0 ? [`Open each and see that the whole piece is on it:\n${cut.join('\n')}`] : []),
        missing.length > 0 ? `Seen in the same scenes and not registered yet: ${missing.join(', ')}.` : 'Everything in these scenes is registered.',
      ].join('\n')
    },
  )
}
