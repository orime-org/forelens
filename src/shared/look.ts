// The things the preview draws as what they are; everything else is a block of its size.
export const LOOKS = ['table', 'desk', 'chair', 'sofa', 'bed', 'cabinet', 'shelf', 'lamp', 'floor-lamp', 'door', 'window', 'screen', 'wall', 'column', 'counter', 'stairs', 'car', 'bicycle', 'bag', 'cup', 'phone', 'letter'] as const
export type Look = (typeof LOOKS)[number]

// What a prop is drawn as, told by its prefab's name: `chair`, `reading-chair` and `lobby-coffee-table` are a chair, a
// chair and a table. The last word that names a thing counts, as in English.
export function lookOf(prefab: string): Look | undefined {
  if (prefab.endsWith('floor-lamp')) return 'floor-lamp'
  return prefab.split('-').findLast((word): word is Look => (LOOKS as readonly string[]).includes(word))
}
