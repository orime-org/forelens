import type { JSX } from 'react'
import type { Annotation } from '../../../shared/workspace/records.js'
import type { pinOf } from '../app/workspace.js'

// A note pinned where it was made: the colour and letter of the agent it went to, faded once done, lit after Take a look.
// It sits at its share of the width and height, or, on a page (`pageScroll` given), at its height in page pixels, or
// where `at` says, in pixels.
export function Pin({ pin, lit, pageScroll, at, onOpen }: { pin: ReturnType<typeof pinOf>; lit: boolean; pageScroll?: number; at?: { x: number; y: number } | undefined; onOpen(annotation: Annotation): void }): JSX.Element {
  const on = pin.annotation.on as { x: number; y: number }
  return (
    <button
      className={`pin avatar-${pin.color}${pin.done ? ' done' : ''}${lit ? ' highlighted' : ''}`}
      style={at ? { left: at.x, top: at.y } : { left: `${on.x * 100}%`, top: pageScroll === undefined ? `${on.y * 100}%` : on.y - pageScroll }}
      data-testid={`pin-${pin.annotation.id}`}
      title={pin.annotation.text}
      onClick={(e) => {
        e.stopPropagation()
        onOpen(pin.annotation)
      }}
    >
      {pin.letter}
    </button>
  )
}
