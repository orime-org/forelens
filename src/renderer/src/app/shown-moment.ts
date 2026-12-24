import type { Attachment } from '../../../shared/workspace/records.js'
import { bridge } from '../bridge.js'
import { attachmentsFrom } from './files.js'

// What a video shows in the window right now, with a ring where the user pointed: an agent cannot be counted on to
// have a way to take a frame out of a video. Without the picture the note still goes out with its moment and place.
export async function shownMoment(video: Element | null, point: { x: number; y: number }, name: string): Promise<Attachment[]> {
  try {
    const { x, y, width, height } = video!.getBoundingClientRect()
    const shown = await createImageBitmap(new Blob([await bridge.pictureOf({ x, y, width, height })]))
    const canvas = document.createElement('canvas')
    canvas.width = shown.width
    canvas.height = shown.height
    const pen = canvas.getContext('2d')!
    pen.drawImage(shown, 0, 0)
    for (const [colour, line] of [['white', 0.012], ['red', 0.006]] as const) {
      pen.strokeStyle = colour
      pen.lineWidth = shown.height * line
      pen.beginPath()
      pen.arc(((point.x - x) / width) * shown.width, ((point.y - y) / height) * shown.height, shown.height * 0.06, 0, Math.PI * 2)
      pen.stroke()
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    return attachmentsFrom([new File([blob!], `${name}.jpg`, { type: 'image/jpeg' })])
  } catch {
    return []
  }
}
