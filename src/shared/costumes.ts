import costumes from './costumes.json' with { type: 'json' }

// The costumes ForeLens comes with, from Shisei (https://github.com/wquguru/shisei at 4ad9e43, CC0 1.0): those it rates
// for everybody and has pictures of. `look` is what each is, in words for a prompt. assets/costumes/sheet/<id>.webp has
// it from the front, the front three-quarter, the side and the back, a side without a picture left empty, and
// small/<id>.webp is its card. Names are in locales/<code>.json, as `costume.<id>` and `costume.kind.<kind>`.
export const COSTUME_GROUPS = ['chinese', 'peoples', 'western', 'today', 'formal', 'work', 'sport', 'home', 'feast', 'fantasy', 'headwear'] as const
export interface Costume {
  id: string
  group: (typeof COSTUME_GROUPS)[number]
  kind: string
  who: 'woman' | 'man' | 'anyone'
  look: string
}
export const COSTUMES = costumes as Costume[]
