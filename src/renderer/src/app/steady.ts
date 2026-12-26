import { useMemo, useRef } from 'react'

// The same object for as long as the component is on screen, whose functions are always the newest ones: what is given
// it is not drawn again each time these are made anew.
export function useSteady<T extends object>(now: T): T {
  const latest = useRef(now)
  latest.current = now
  return useMemo(
    () =>
      new Proxy({} as T, {
        get:
          (_, name) =>
          (...given: unknown[]) =>
            (Reflect.get(latest.current, name) as (...given: unknown[]) => unknown)(...given),
      }),
    [],
  )
}
