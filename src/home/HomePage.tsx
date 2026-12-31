import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useEditor } from '../state/store'
import { useTheme } from '../hooks/useTheme'
import { openEditor } from '../app/router'
import { prefersReducedMotion } from '../utils/platform'
import { HeroDemo } from './HeroDemo'
import { SavedGraphs } from './SavedGraphs'
import { FeatureGrid } from './FeatureGrid'
import { ExampleGallery } from './ExampleGallery'
import { HeroStage } from './HeroStage'
import { BrandMark } from './BrandMark'
import { useHydrated } from '../hooks/useHydrated'
import { PageLinks } from '../pages/PageLinks'
import { PAGE_LINKS } from '../pages/site'
import { AccountMenu, AuthErrorNotice } from '../auth/AccountMenu'
import './home.css'

/* The theme key's two legends: a crescent to go dark, a sun to go light. */
const MoonGlyph = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
    <path d="M8.82 3.09A7.5 7.5 0 1 0 17.41 11.68A6.2 6.2 0 0 1 8.82 3.09Z" fill="currentColor" />
  </svg>
)

const SunGlyph = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true" className="gz-home-sun">
    <circle cx="10" cy="10" r="4.2" />
    <path d="M10 1v3M10 16v3M1 10h3M16 10h3M3.6 3.6l2.1 2.1M14.3 14.3l2.1 2.1M3.6 16.4l2.1-2.1M14.3 5.7l2.1-2.1" />
  </svg>
)

/** Staggers the hero's entrance; the animation itself lives in home.css. */
const rise = (delay: number) => ({ '--gz-delay': `${delay}ms` }) as CSSProperties

/**
 * A button rather than an `#examples` link: the URL hash is the router's, and a
 * fragment there would be read as a route.
 *
 * Scrolling alone would leave keyboard and screen reader users back in the
 * hero, so focus follows the view to the section's heading. It is moved
 * without scrolling, which would otherwise cut the smooth scroll short.
 */
const scrollToExamples = () => {
  document.getElementById('examples')?.scrollIntoView?.({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
  document.getElementById('home-examples')?.focus({ preventScroll: true })
}

/**
 * The front door, laid out like the instrument it opens: the name and its
 * two keys beside a small quick-start unit, then the live demo as a panel
 * of the real thing, what else the workbench does as a spec sheet, and the
 * examples as a tray of tiles. Every route into the product is one click, and
 * nothing here asks for an account.
 */
export const HomePage = () => {
  const { dark } = useTheme()
  const setTheme = useEditor((s) => s.setTheme)
  const savedName = useEditor((s) => s.name)
  const hydrated = useHydrated()
  const hasGraph = useEditor((s) => s.doc.vertices.length > 0)
  const hasSession = hydrated && hasGraph

  // The hero's title is the name and the mark, so while it is on screen the
  // head does not repeat them; they come up in the head once it scrolls away.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [titleInView, setTitleInView] = useState(false)
  useEffect(() => {
    const title = titleRef.current
    if (!title || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => setTitleInView(entry?.isIntersecting ?? false),
      // The sticky head covers the top of the page.
      { rootMargin: '-56px 0px 0px 0px' },
    )
    observer.observe(title)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="gz-home">
      <header className="gz-home-head sticky top-0 z-30">
        <div className="gz-home-wrap gz-home-head-row">
          <span className="gz-home-brand" data-tucked={titleInView || undefined}>
            <BrandMark />
            <span>Graphualize</span>
          </span>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              className="gz-home-icon-btn"
              onClick={() => setTheme(dark ? 'light' : 'dark')}
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {dark ? <SunGlyph /> : <MoonGlyph />}
            </button>
            {hydrated && <AccountMenu compact />}
            {/* On a phone the visible word is "Workbench", which says where the
                button goes beside an icon-only sign-in; the name stays whole. */}
            <button
              type="button"
              className="gz-home-open"
              onClick={() => openEditor()}
              aria-label="Open the workbench"
            >
              <span className="sm:hidden">Workbench</span>
              <span className="hidden sm:inline">Open the workbench</span>
            </button>
          </div>
        </div>
        {hydrated && <AuthErrorNotice />}
      </header>

      <main>
        {/* The name, what the tool is and the two ways in; then the stage, an
            instrument with a graph alive on its display. */}
        <section className="gz-home-wrap gz-home-hero">
          <div className="gz-home-hero-copy">
            <h1 ref={titleRef} className="gz-home-title gz-home-rise" style={rise(0)}>
              <BrandMark />
              Graphualize
            </h1>
            <div className="gz-home-hero-side">
              <p className="gz-home-lede gz-home-rise" style={rise(70)}>
                A free graph theory workbench that runs in your browser. Draw a graph, watch its
                properties update as you edit, and click any property to see the vertices and
                edges behind it.
              </p>

              <div className="gz-home-actions gz-home-rise" style={rise(140)}>
                <button type="button" className="gz-home-start" onClick={() => openEditor()}>
                  <span className="max-w-[16rem] truncate">
                    {hasSession ? `Continue “${savedName}”` : 'Start drawing'}
                  </span>
                </button>
                <button type="button" className="gz-home-browse" onClick={scrollToExamples}>
                  Browse examples
                </button>
              </div>
            </div>
          </div>

          <div className="gz-home-hero-unit gz-home-rise" style={rise(210)}>
            <HeroStage />
          </div>
        </section>

        <div className="gz-home-wrap gz-home-plate-wrap gz-home-rise" style={rise(300)}>
          <HeroDemo />
        </div>

        <div className="gz-home-wrap">
          {hydrated && <SavedGraphs />}
        </div>

        <section aria-labelledby="home-features" className="gz-home-wrap gz-home-section gz-home-features">
          <div className="gz-home-section-head">
            <h2 id="home-features" className="gz-home-h2">
              Features
            </h2>
          </div>
          <FeatureGrid />
        </section>

        <section
          id="examples"
          aria-labelledby="home-examples"
          className="gz-home-wrap gz-home-section scroll-mt-20"
        >
          <div className="gz-home-section-head">
            {/* Focusable from script only, so "Browse examples" can take focus here. */}
            <h2 id="home-examples" tabIndex={-1} className="gz-home-h2">
              Examples
            </h2>
          </div>
          <ExampleGallery />
        </section>

        <section aria-labelledby="home-pages" className="gz-home-wrap gz-home-section">
          <div className="gz-home-section-head">
            <h2 id="home-pages" className="gz-home-h2">
              Calculators and famous graphs
            </h2>
          </div>
          <div className="gz-links-pair">
            <div>
              <h3>Calculators</h3>
              <PageLinks pages={PAGE_LINKS.filter((page) => page.group === 'calculators')} />
            </div>
            <div>
              <h3>Famous graphs</h3>
              <PageLinks pages={PAGE_LINKS.filter((page) => page.group === 'graphs')} />
            </div>
          </div>
        </section>
      </main>

      <footer className="gz-home-colophon">
        <div className="gz-home-wrap">
          <BrandMark size={22} />
          <p className="gz-home-colophon-name">Graphualize</p>
          <p className="gz-home-colophon-small">Built with React, TypeScript and Cytoscape.js</p>
        </div>
      </footer>
    </div>
  )
}
