import { useEffect, useSyncExternalStore } from 'react'
import { useEditor } from '../state/store'

const prefersDark = (): boolean => {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

const onSystemChange = (changed: () => void): (() => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Resolves the theme preference against the OS setting and applies it. */
export const useTheme = (): { dark: boolean } => {
  const preference = useEditor((s) => s.theme)
  // The page is written ahead of time by day, so taking it over starts there.
  const systemDark = useSyncExternalStore(onSystemChange, prefersDark, () => false)

  const dark = preference === 'system' ? systemDark : preference === 'dark'

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', dark)
    root.style.colorScheme = dark ? 'dark' : 'light'
  }, [dark])

  return { dark }
}
