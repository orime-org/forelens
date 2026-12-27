// Draws the picture of each hairstyle of the library, on a head without a face, so that nothing but the hair is taken
// from it, with the model the film's pictures are made with. Run it again for the ones whose words changed:
//   node --env-file=.env scripts/draw-hairstyles.mjs [ids; none draws those without a picture]
// It needs ffmpeg and costs one small picture for each hairstyle.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { drawAll } from './draw-examples.mjs'

const all = JSON.parse(readFileSync(resolve(import.meta.dirname, '../src/shared/hairstyles.json'), 'utf8'))
await drawAll({
  out: resolve(import.meta.dirname, '../src/renderer/src/assets/hairstyles'),
  ids: all.map((h) => h.id),
  promptOf: (id) =>
    `A studio reference photograph of one hairstyle: ${all.find((h) => h.id === id).look}.\n\nIt is shown three times side by side on the same matte pale grey display head with neck and shoulders, all three the same size and height: at the left seen exactly from the front; in the middle in exact profile, the head pointing to the left edge of the picture; at the right seen exactly from behind. The display head is a smooth blank form: no eyes, no eyebrows, no mouth, no skin colour, only a slight nose, and ears where the hair leaves them free; below the neck it is a plain flat shop-display stand, not a body. The hair is real human hair, sharp down to single strands, the same cut, length and colour in all three. From the top of the hair to the chest everything is inside the picture, with room above. Plain even light grey background, soft even daylight, no clothes, no hands, no text, no frame.`,
  width: 1200,
})
