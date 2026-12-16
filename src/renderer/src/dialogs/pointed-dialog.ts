import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

// A modal box that opens next to the point the user pointed at and stays inside the window, also when what it holds
// makes it larger.
export function usePointedDialog(screen: { x: number; y: number }): { box: RefObject<HTMLDialogElement | null>; style: { left: number; top: number } } {
  const box = useRef<HTMLDialogElement>(null)
  const [pos, setPos] = useState(screen)
  useEffect(() => {
    const d = box.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  useLayoutEffect(() => {
    const place = (): void => {
      const b = box.current!.getBoundingClientRect()
      setPos({ x: Math.max(8, Math.min(screen.x + 12, window.innerWidth - b.width - 8)), y: Math.max(8, Math.min(screen.y + 12, window.innerHeight - b.height - 8)) })
    }
    place()
    const sized = new ResizeObserver(place)
    sized.observe(box.current!)
    sized.observe(document.documentElement)
    return () => sized.disconnect()
  }, [screen])
  return { box, style: { left: pos.x, top: pos.y } }
}
