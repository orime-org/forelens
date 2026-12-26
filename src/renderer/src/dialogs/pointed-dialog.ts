import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'

// What was clicked, by its edges on screen.
export interface Anchor {
  left: number
  top: number
  right: number
  bottom: number
}

export function anchorOf(el: Element): Anchor {
  const { left, top, right, bottom } = el.getBoundingClientRect()
  return { left, top, right, bottom }
}

const GAP = 8

// A modal box that opens next to the point the user pointed at, or above what they clicked with its left edges lined
// up (below it when there is no room above), and stays inside the window, also when what it holds makes it larger.
// A click beside it calls `onBeside`: the box closes there unless the user has written something in it.
export function usePointedDialog(
  screen: { x: number; y: number } | Anchor,
  onBeside: () => void,
): { box: RefObject<HTMLDialogElement | null>; style: { left: number; top: number }; onPointerDown(e: PointerEvent): void } {
  const box = useRef<HTMLDialogElement>(null)
  const [pos, setPos] = useState('left' in screen ? { x: screen.left, y: screen.top } : screen)
  useEffect(() => {
    const d = box.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  useLayoutEffect(() => {
    const place = (): void => {
      const b = box.current!.getBoundingClientRect()
      const above = 'left' in screen ? screen.top - b.height - GAP : 0
      const want =
        'left' in screen
          ? { x: screen.left, y: above >= GAP ? above : screen.bottom + GAP }
          : {
              x: screen.x + 12 + b.width + GAP > window.innerWidth && screen.x - 12 - b.width >= GAP ? screen.x - 12 - b.width : screen.x + 12,
              y: screen.y + 12,
            }
      setPos({ x: Math.max(GAP, Math.min(want.x, window.innerWidth - b.width - GAP)), y: Math.max(GAP, Math.min(want.y, window.innerHeight - b.height - GAP)) })
    }
    place()
    const sized = new ResizeObserver(place)
    sized.observe(box.current!)
    sized.observe(document.documentElement)
    return () => sized.disconnect()
  }, [screen])
  const onPointerDown = (e: PointerEvent): void => {
    const b = box.current!.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) onBeside()
  }
  return { box, style: { left: pos.x, top: pos.y }, onPointerDown }
}
