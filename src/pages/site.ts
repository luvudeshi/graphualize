/**
 * Where the site is published, with no trailing slash. Canonical links, the
 * sitemap and share previews are all built from it, so moving to another
 * domain is this one value: set `VITE_SITE_URL` in the build's environment,
 * or change the default here.
 */
export const SITE_URL: string = (
  import.meta.env.VITE_SITE_URL || 'https://graphualize.vercel.app'
).replace(/\/+$/, '')

/**
 * The pages with an address of their own, in the order they are listed. Kept
 * apart from their text so the home page can link to them, and the entry
 * script can recognise them, without loading what they say.
 */
export const PAGE_LINKS = [
  {
    slug: 'chromatic-number-calculator',
    name: 'Chromatic number calculator',
    line: 'The fewest colours a graph needs, with a colouring that uses them.',
    group: 'calculators',
  },
  {
    slug: 'bipartite-graph-checker',
    name: 'Bipartite graph checker',
    line: 'The two sides of the graph, or the odd cycle that rules them out.',
    group: 'calculators',
  },
  {
    slug: 'planar-graph-checker',
    name: 'Planar graph checker',
    line: 'Whether a graph can be drawn with no edges crossing, and why.',
    group: 'calculators',
  },
  {
    slug: 'eulerian-path-calculator',
    name: 'Eulerian path calculator',
    line: 'A walk that uses every edge once, or the odd vertices in its way.',
    group: 'calculators',
  },
  {
    slug: 'hamiltonian-cycle-finder',
    name: 'Hamiltonian cycle finder',
    line: 'A tour that visits every vertex once, found by exhaustive search.',
    group: 'calculators',
  },
  {
    slug: 'dijkstra-shortest-path-calculator',
    name: 'Dijkstra shortest path calculator',
    line: 'The shortest route from one vertex to each of the others.',
    group: 'calculators',
  },
  {
    slug: 'adjacency-matrix-to-graph',
    name: 'Adjacency matrix to graph',
    line: 'Paste a matrix and see the graph it describes.',
    group: 'calculators',
  },
  {
    slug: 'petersen-graph',
    name: 'Petersen graph',
    line: 'Ten vertices, fifteen edges, and a counterexample to a great deal.',
    group: 'graphs',
  },
  {
    slug: 'complete-graph-k5',
    name: 'Complete graph K5',
    line: 'Five vertices, all joined: the smallest graph that is not planar.',
    group: 'graphs',
  },
  {
    slug: 'utility-graph-k33',
    name: 'Utility graph K3,3',
    line: 'Three houses, three utilities, and no way to avoid a crossing.',
    group: 'graphs',
  },
  {
    slug: 'seven-bridges-of-konigsberg',
    name: 'Seven bridges of Königsberg',
    line: 'The walk Euler proved impossible in 1736.',
    group: 'graphs',
  },
] as const

export type PageSlug = (typeof PAGE_LINKS)[number]['slug']

/** The page at a path such as `/petersen-graph`, or null for the app itself. */
export const slugFromPath = (pathname: string): PageSlug | null => {
  const path = pathname.replace(/^\/+|\/+$/g, '').replace(/\.html$/, '')
  return PAGE_LINKS.find((page) => page.slug === path)?.slug ?? null
}

/**
 * A link to one of the pages. The single-file build is opened from disk, where
 * the pages do not exist, so there it leads to the site.
 */
export const pageHref = (slug: PageSlug): string =>
  typeof window !== 'undefined' && window.location.protocol === 'file:'
    ? `${SITE_URL}/${slug}`
    : `/${slug}`
