import costumes from './costumes.json' with { type: 'json' }
import hairstyles from './hairstyles.json' with { type: 'json' }

// What ForeLens comes with for people to wear. `look` is what each is, in words for a prompt. Names are in
// locales/<code>.json, as `<shelf>.<id>` and `<shelf>.kind.<kind>`.
export interface Wear {
  id: string
  group: string
  kind?: string
  who: 'woman' | 'man' | 'anyone'
  look: string
}
export type WearShelf = 'costume' | 'hair'
export const WEAR: Record<WearShelf, { groups: string[]; all: Wear[] }> = {
  // From Shisei (https://github.com/wquguru/shisei at 4ad9e43, CC0 1.0): those it rates for everybody and has pictures
  // of. assets/costumes/sheet/<id>.webp has it from the front, the front three-quarter, the side and the back, a side
  // without a picture left empty, and small/<id>.webp is its card.
  costume: { groups: ['chinese', 'peoples', 'western', 'today', 'formal', 'work', 'sport', 'home', 'feast', 'fantasy', 'headwear'], all: costumes as Wear[] },
  // assets/hairstyles/<id>.jpg has it from the front, the side and the back (scripts/draw-hairstyles.mjs).
  hair: { groups: ['short', 'medium', 'long', 'tied', 'men', 'textured', 'ages', 'period'], all: hairstyles as Wear[] },
}
