// What a film is written down in, in the order it is made: what it is made from, the script, the plan for picture and
// sound, and each scene's shots.
export const PAPERS = ['original', 'script', 'plan', 'shots'] as const
export type Paper = (typeof PAPERS)[number]

// A kept file's own name, without the short code ForeLens adds to it.
export const paperName = (path: string): string => path.split('/').pop()!.replace(/-[0-9a-f]{8}(?=\.[^.]+$)/, '')

// A scene's summary holds what happens in it, then a numbered line for each shot planned.
export function plannedShots(summary: string): { about: string; shots: string[] } {
  const lines = summary.split('\n').filter((l) => l.trim())
  return { about: lines.filter((l) => !/^\d+\. /.test(l)).join('\n'), shots: lines.filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, '')) }
}

export const withShots = (about: string, shots: string[]): string => [about, ...shots.map((shot, i) => `${i + 1}. ${shot}`)].filter(Boolean).join('\n')

// The words of a text file, also of one in the older Chinese encoding many novels are passed around in.
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    const [a, b] = bytes
    return new TextDecoder(a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : 'gb18030').decode(bytes)
  }
}
