import { z } from 'zod'

// What each piece of the film looks like, as its base picture shows it, and what a place sounds like and is lit by.
// Every clip is made from it and held against it: a chair that is only somewhere on the picture of a room came out blue
// in one scene and green in the next.
export const PieceSchema = z.object({
  name: z.string().min(1),
  // As it is for a time; left out, as on its base picture.
  state: z.string().min(1).optional(),
  colour: z.string().min(1),
  material: z.string().min(1),
  size: z.string().min(1),
  // The picture it was read from, and the part of that picture which shows it alone.
  from: z.string().min(1),
  picture: z.string().min(1),
})
export type RegisteredPiece = z.infer<typeof PieceSchema>
export const RegisterSchema = z.object({
  pieces: z.array(PieceSchema).default([]),
  places: z.array(z.object({ name: z.string().min(1), light: z.string().min(1), ambience: z.string().min(1) })).default([]),
})
export type Register = z.infer<typeof RegisterSchema>

const pieceText = (p: RegisteredPiece): string =>
  `${p.name}${p.state ? ` as "${p.state}"` : ''}: ${p.colour}; ${p.material}; ${p.size}. Alone on ${p.picture}, cut out of ${p.from}`
// The register in words; `names`: only of these pieces and places.
export const registerLines = (r: Register, names?: string[]): string[] => [
  ...r.places.flatMap((x) =>
    !names || names.includes(x.name) ? [`${x.name}, the place: light: ${x.light}; heard there when nobody speaks: ${x.ambience}`] : [],
  ),
  ...r.pieces.flatMap((x) => (!names || names.includes(x.name) ? [pieceText(x)] : [])),
]
