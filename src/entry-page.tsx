import type { ReactElement } from 'react'
import { SearchPage } from './pages/SearchPage'
import { pageBySlug } from './pages/content'
import type { PageSlug } from './pages/site'

export const pageElement = (slug: PageSlug): ReactElement => <SearchPage page={pageBySlug(slug)} />

/** These pages have no theme key, so they follow the system and nothing else. */
export const followSystemTheme = (): void => {
  const query = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!query) return
  const apply = () => {
    document.documentElement.classList.toggle('dark', query.matches)
    document.documentElement.style.colorScheme = query.matches ? 'dark' : 'light'
  }
  apply()
  query.addEventListener('change', apply)
}
