import type { CSSProperties, JSX } from 'react'
import type { Annotation } from '../../../shared/workspace/records.js'
import type { pinOf } from '../app/workspace.js'

// A note pinned where it was made: the colour and letter of the agent it went to, faded once done, lit after Take a look.
export function Pin({ pin, lit, style, onOpen }: { pin: ReturnType<typeof pinOf>; lit: boolean; style: CSSProperties; onOpen(annotation: Annotation): void }): JSX.Element {
  return (
    <button
      className={`pin avatar-${pin.color}${pin.done ? ' done' : ''}${lit ? ' highlighted' : ''}`}
      style={style}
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
