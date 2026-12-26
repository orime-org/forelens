import { useLayoutEffect, useRef, type RefObject } from 'react'

function scrollerOf(el: HTMLElement): HTMLElement {
  let at = el
  while (at.parentElement && !/auto|scroll/.test(getComputedStyle(at).overflowY)) at = at.parentElement
  return at
}
const topIn = (box: HTMLElement, card: Element): number => card.getBoundingClientRect().top - box.getBoundingClientRect().top

// A page of cards that gives way to another in the same scrolled box and comes back where the user left it. `page` names
// what is shown; null is a page that always begins at its top. The ref goes on what is shown, or on the box itself.
// The place is a card and not a number of pixels: cards out of sight have only a guessed height (`content-visibility`),
// so the same list is not as long the second time.
export function useKeptPlace(page: string | null): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null)
  const places = useRef<Record<string, { card: number; top: number } | undefined>>({})
  useLayoutEffect(() => {
    const box = scrollerOf(ref.current!)
    const cards = (): Element[] => [...box.querySelectorAll('.library-card')]
    const place = page === null ? undefined : places.current[page]
    let frame = 0
    // Every way to another page is a click.
    const keep = (): void => {
      const all = cards()
      const card = all.findIndex((c) => topIn(box, c) + c.clientHeight > 0)
      places.current[page!] = box.scrollTop > 0 && card >= 0 ? { card, top: topIn(box, all[card]!) } : undefined
    }
    // The cards that come into sight get their real height with the next picture, and the end of the list moves with them.
    const settle = (left: number): void => {
      const card = place && cards()[place.card]
      if (card) box.scrollTop += topIn(box, card) - place.top
      if (card && left > 0) frame = requestAnimationFrame(() => settle(left - 1))
      else if (page !== null) document.addEventListener('click', keep, true)
    }
    box.scrollTop = 0
    settle(3)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('click', keep, true)
    }
  }, [page])
  return ref
}
