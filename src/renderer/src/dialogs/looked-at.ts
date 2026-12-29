import { useRef, useState } from 'react'
import type { Viewed } from './FileDialog.js'

const keyOf = (v: Viewed): string => ('assetId' in v ? v.assetId : v.path)

export interface LookedAt {
  // The one that shows, and a key that is new each time another one does.
  viewed: Viewed | null
  key: string
  show(next: Viewed): void
  // To the one before; undefined on the first.
  back: (() => void) | undefined
  close(): void
  // The second each video and sound was left at, by its address.
  moments: Map<string, number>
  // Whether another version is being picked, so that the list of them stays open from one to the next.
  choosing: { current: boolean }
}

// The files looked at one after the other since the file dialog opened.
export function useLookedAt(): LookedAt {
  const [all, setAll] = useState<Viewed[]>([])
  const moments = useRef(new Map<string, number>()).current
  const choosing = useRef(false)
  const viewed = all.at(-1) ?? null
  return {
    viewed,
    key: viewed ? `${all.length} ${keyOf(viewed)}` : '',
    show: (next) => setAll((was) => [...(was.length > 0 && keyOf(was.at(-1)!) === keyOf(next) ? was.slice(0, -1) : was), next]),
    back: all.length > 1 ? () => setAll((was) => was.slice(0, -1)) : undefined,
    close: () => {
      moments.clear()
      setAll([])
    },
    moments,
    choosing,
  }
}
