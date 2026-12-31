import { useSyncExternalStore } from 'react'

const never = () => () => {}

/**
 * False while the browser is taking over a page that was written ahead of
 * time, then true. Anything only this browser knows — a saved graph, a
 * session — waits for it, so the first render matches the page as written.
 * A page drawn from scratch is true from the start.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
