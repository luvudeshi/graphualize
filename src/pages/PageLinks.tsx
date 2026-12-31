import { pageHref, type PAGE_LINKS } from './site'
import './links.css'

/** A list of pages, each a link with a line on what is there. */
export const PageLinks = ({ pages }: { pages: readonly (typeof PAGE_LINKS)[number][] }) => (
  <ul className="gz-links">
    {pages.map((page) => (
      <li key={page.slug}>
        <a href={pageHref(page.slug)}>
          <span className="gz-links-name">{page.name}</span>
          <span className="gz-links-line">{page.line}</span>
        </a>
      </li>
    ))}
  </ul>
)
