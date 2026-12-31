/* oxlint-disable react/only-export-components -- never hot-reloaded: it runs once, in the build. */
/**
 * Writes the pages as HTML at build time. Only `scripts/prerender.mjs` loads
 * this; none of it reaches the browser.
 */
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { App } from './App'
import { pageElement } from './entry-page'
import { PAGES } from './pages/content'
import { PAGE_LINKS, SITE_URL, type PageSlug } from './pages/site'

export { PAGE_LINKS, PAGES, SITE_URL }

export const renderHome = (): string =>
  renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  )

export const renderPage = (slug: PageSlug): string =>
  renderToString(<StrictMode>{pageElement(slug)}</StrictMode>)
