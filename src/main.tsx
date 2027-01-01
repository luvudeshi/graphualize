import { StrictMode, type ReactElement } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import { parseRoute } from './app/router'
import { captureGoogleReturn } from './auth/google'
import { slugFromPath } from './pages/site'

const found = document.getElementById('root')
if (!found) throw new Error('Graphualize could not find its root element.')
const container: HTMLElement = found

/**
 * The home page and the search pages arrive already written (see
 * `scripts/prerender.mjs`), and React takes them over in place. The workbench
 * shares the home page's address, so when the hash asks for it the home page
 * is cleared away first; a script in the head has kept it from showing.
 */
const start = (element: ReactElement, written: boolean) => {
  const tree = <StrictMode>{element}</StrictMode>
  if (written && container.firstElementChild) {
    hydrateRoot(container, tree)
  } else {
    container.replaceChildren()
    createRoot(container).render(tree)
  }
  delete document.documentElement.dataset.boot
}

// Before the fragment is read as a route.
captureGoogleReturn()

const slug = slugFromPath(window.location.pathname)

if (slug) {
  document.documentElement.dataset.route = 'home'
  void import('./entry-page').then(({ pageElement, followSystemTheme }) => {
    followSystemTheme()
    start(pageElement(slug), true)
  })
} else {
  void import('./entry-app').then(({ appElement }) => {
    start(appElement(), parseRoute(window.location.hash).name === 'home')
  })
}
