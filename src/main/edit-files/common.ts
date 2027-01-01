import type { EditClip, EditMedia, EditPlan } from '../../shared/edit-plan.js'

// A frame rate as editing programs write it: 29.97 is 30 a second, slowed down by 1000/1001.
export interface Rate {
  base: number
  ntsc: boolean
}
export const rateOf = (fps: number): Rate => {
  const base = Math.round(fps)
  return { base, ntsc: Math.abs(fps - (base * 1000) / 1001) < 0.005 }
}
export const exact = ({ base, ntsc }: Rate): number => (ntsc ? (base * 1000) / 1001 : base)

// A file counts its own frames; a sound has none and goes by the film's.
export const ratesOf = (plan: EditPlan, media: EditMedia): Rate => rateOf(media.video?.fps ?? plan.fps)
export const framesIn = (media: EditMedia, fps: number): number => Math.max(1, Math.floor(media.seconds * fps + 0.05))

// What a clip takes of its file, in frames of `fps`, never past the file's end.
export function takenOf(plan: EditPlan, clip: EditClip, media: EditMedia, fps: number): { from: number; to: number } {
  const all = framesIn(media, fps)
  const length = Math.min(all, Math.max(1, Math.round(((clip.end - clip.start) / plan.fps) * fps)))
  const from = Math.min(Math.round(clip.from * fps), all - length)
  return { from, to: from + length }
}

// How much larger than its own pixels a picture stands in the film: whole in it, or filling it when only a few pixels
// are missing, as the film is exported (join-videos.ts).
export function scaleOf({ width, height }: EditPlan, video: { width: number; height: number }): { scale: number; fit: number } {
  const [across, down] = [width / video.width, height / video.height]
  const fit = Math.min(across, down)
  return { fit, scale: Math.abs(across / down - 1) < 0.05 ? Math.max(across, down) : fit }
}

export const mediaOf = (plan: EditPlan): ((id: string) => EditMedia) => {
  const all = new Map(plan.media.map((m) => [m.id, m]))
  return (id) => {
    const media = all.get(id)
    if (!media) throw new Error(`a clip points at ${id}, which is not among the files`)
    return media
  }
}

const ESCAPED: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '\n': '&#10;' }
const escape = (text: string): string =>
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"'\n]/g, (c) => ESCAPED[c]!)

// An XML element: with other elements in it, or with a word or a number.
export type Xml = { xml: string }
export function el(name: string, attributes: Record<string, string | number> = {}, inside: Xml[] | string | number = []): Xml {
  const head = `${name}${Object.entries(attributes)
    .map(([k, v]) => ` ${k}="${escape(String(v))}"`)
    .join('')}`
  const body = Array.isArray(inside) ? inside.map((x) => `\n${x.xml}`.replaceAll('\n', '\n  ')).join('') : escape(String(inside))
  if (!body) return { xml: `<${head}/>` }
  return { xml: `<${head}>${body}${Array.isArray(inside) ? '\n' : ''}</${name}>` }
}
