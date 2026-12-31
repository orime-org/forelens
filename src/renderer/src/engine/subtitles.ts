import { wordsOf, type Cue, type Languages } from '../../../shared/subtitles.js'

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
// The same characters are drawn a little otherwise in Japanese and in Chinese.
// ponytail: traditional Chinese has the shapes of the mainland; add Noto Sans TC when somebody in Taiwan minds.
const familyOf = (text: string): string => {
  const [sc, jp, kr] = ['"Noto Sans SC Variable"', '"Noto Sans JP Variable"', '"Noto Sans KR Variable"']
  // Letters are the same in all three; only the Korean one has marks such as "…" where letters want them.
  const order = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? [jp, sc, kr] : /\p{Script=Han}/u.test(text) ? [sc, jp, kr] : [kr, sc, jp]
  return [...order, 'sans-serif'].join(', ')
}

// A font is not there until it is asked for, and a canvas does not wait for it.
export async function loadSubtitleFont(cues: Pick<Cue, 'text' | 'second'>[]): Promise<void> {
  const texts = new Set(cues.flatMap((c) => [c.text, c.second ?? '']).filter((text) => text.trim()))
  await Promise.all([...texts].map((text) => document.fonts.load(`500 40px ${familyOf(text)}`, text)))
}

// Words that are wider than the picture, over as many lines as they need.
function wrapped(context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, text: string, most: number): string[] {
  const lines = ['']
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) {
    const longer = lines.at(-1)! + segment
    if (lines.at(-1) && !/^[\s\p{P}]+$/u.test(segment) && context.measureText(longer).width > most) lines.push(segment)
    else lines[lines.length - 1] = longer
  }
  return lines.map((l) => l.trim())
}

// The one look of subtitles, on the screen as in an export: white with a dark edge, centred at the bottom of the picture
// that fills `area`, the second language smaller below the first.
export function drawSubtitles(
  context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  area: { x: number; y: number; width: number; height: number },
  cues: Pick<Cue, 'text' | 'second'>[],
  languages: Languages,
): void {
  const unit = Math.min(area.width, area.height)
  const fontOf = (text: string, under: boolean): { size: number; font: string } => {
    const size = unit * (CJK.test(text) ? 0.062 : 0.058) * (under ? 0.8 : 1)
    return { size, font: `500 ${size}px ${familyOf(text)}` }
  }
  context.save()
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'
  context.lineJoin = 'round'
  const lines = cues
    .flatMap((c) => wordsOf(c, languages))
    .flatMap(({ text, under }) => {
      const { size, font } = fontOf(text, under)
      context.font = font
      return text
        .split('\n')
        .flatMap((own) => wrapped(context, own, area.width * 0.9))
        .map((line) => ({ line, size, font }))
    })
  let y = area.y + area.height - unit * 0.05
  for (const { line, size, font } of lines.toReversed()) {
    const x = area.x + area.width / 2
    context.font = font
    context.lineWidth = size * 0.12
    context.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    context.shadowColor = 'rgba(0, 0, 0, 0.5)'
    context.shadowBlur = size * 0.12
    context.shadowOffsetY = size * 0.04
    context.strokeText(line, x, y)
    context.shadowColor = 'transparent'
    context.fillStyle = '#fff'
    context.fillText(line, x, y)
    y -= size * 1.3
  }
  context.restore()
}
