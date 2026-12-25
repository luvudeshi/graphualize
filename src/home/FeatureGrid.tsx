import type { ReactNode } from 'react'
import { EDGE_INKS, edgeInks } from './byrne'

/**
 * What the workbench does beyond the demo above it, set as a spec sheet: one
 * row for each capability, with a small figure in the page's four inks shown
 * on a readout beside it. The figures are inline SVG coloured from the
 * --gz-home-* properties, so they follow the theme and cost no request, and
 * they are hidden from assistive technology: the heading and line beside each
 * carry the meaning.
 */

/* A word joiner after the en dash keeps 'Bellman–Ford' from breaking at it. */
const ALGORITHMS =
  'Step through BFS, DFS, Dijkstra, Bellman–⁠Ford, Prim, Kruskal, topological sort and greedy colouring, forwards or backwards.'

const Figure = ({ children, name }: { children: ReactNode; name?: string }) => (
  <svg viewBox="0 0 120 80" className="gz-home-def-svg" data-fig={name} aria-hidden="true" focusable="false">
    {children}
  </svg>
)

/* Breadth-first search, frozen part-way: the tree found so far in blue, the
   edge being followed in red, the queue in yellow. */
const BFS_AT: Record<string, [number, number]> = {
  a: [12, 40],
  b: [44, 16],
  c: [44, 64],
  d: [80, 8],
  e: [80, 40],
  f: [80, 72],
  g: [110, 24],
}

const BFS_EDGES: [string, string, 'tree' | 'active' | 'idle'][] = [
  ['b', 'c', 'idle'],
  ['c', 'e', 'idle'],
  ['d', 'g', 'idle'],
  ['e', 'g', 'idle'],
  ['a', 'b', 'tree'],
  ['a', 'c', 'tree'],
  ['b', 'd', 'tree'],
  ['b', 'e', 'tree'],
  ['c', 'f', 'active'],
]

const BfsFigure = () => (
  <Figure>
    {BFS_EDGES.map(([p, q, state]) => {
      const [x1, y1] = BFS_AT[p]!
      const [x2, y2] = BFS_AT[q]!
      return (
        <line key={p + q} x1={x1} y1={y1} x2={x2} y2={y2} className="gz-algo-edge" data-state={state} />
      )
    })}
    {Object.entries(BFS_AT).map(([id, [x, y]]) => {
      const state = id === 'c' ? 'current' : 'def'.includes(id) ? 'frontier' : id === 'g' ? 'idle' : 'visited'
      const r = state === 'current' ? 6.5 : state === 'frontier' ? 5.5 : 4
      return <circle key={id} cx={x} cy={y} r={r} className="gz-algo-node" data-state={state} />
    })}
  </Figure>
)

/* A chromatic number pinned between bounds rather than guessed. */
const BoundsFigure = () => (
  <Figure>
    <line x1="4" y1="44" x2="116" y2="44" className="gz-home-ink-line" />
    {[1, 2, 3, 4, 5, 6, 7].map((n) => {
      const x = 10 + (n - 1) * 16.6
      return (
        <g key={n}>
          <line x1={x} y1="39" x2={x} y2="49" className="gz-home-ink-line" />
          <text x={x} y="66" textAnchor="middle" className="gz-home-def-text">
            {n}
          </text>
        </g>
      )
    })}
    <rect x={10 + 2 * 16.6} y="39.5" width={2 * 16.6} height="9" className="gz-home-fill" data-ink="red" />
    <text x={10 + 3 * 16.6} y="28" textAnchor="middle" className="gz-home-def-text" data-italic>
      χ
    </text>
  </Figure>
)

/* The 5-cycle and its adjacency matrix, each entry in the colour of its edge.
   The edges are coloured by the same proper edge colouring as the example
   tiles, so an odd cycle takes three inks, as it must. */
const C5 = Array.from({ length: 5 }, (_, i) => {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5
  return { x: 24 + 19 * Math.cos(angle), y: 41 + 19 * Math.sin(angle) }
})
const C5_EDGES = C5.map((_, i) => ({ id: String(i), source: String(i), target: String((i + 1) % 5) }))
const C5_INKS = edgeInks({ edges: C5_EDGES })
const C5_INK = C5_EDGES.map((edge) => EDGE_INKS[C5_INKS.get(edge.id) ?? 0])
const c5Ink = (i: number, j: number): string | null => {
  if ((i + 1) % 5 === j) return C5_INK[i]!
  if ((j + 1) % 5 === i) return C5_INK[j]!
  return null
}

const MatrixFigure = () => (
  <Figure name="matrix">
    {C5.map((p, i) => {
      const q = C5[(i + 1) % 5]!
      return (
        <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="gz-home-stroke" data-ink={C5_INK[i]} />
      )
    })}
    {C5.map((p, i) => (
      <circle key={i} cx={p.x} cy={p.y} r="2.6" className="gz-home-fill" data-ink="ink" />
    ))}
    <path d="M58 13h-3v56h3M114 13h3v56h-3" className="gz-home-ink-line" fill="none" />
    {C5.map((_, i) =>
      C5.map((__, j) => {
        const ink = c5Ink(i, j)
        return ink ? (
          <rect key={`${i}${j}`} x={59 + j * 11} y={15 + i * 11} width="9" height="9" className="gz-home-fill" data-ink={ink} />
        ) : (
          <rect key={`${i}${j}`} x={61.5 + j * 11} y={17.5 + i * 11} width="4" height="4" className="gz-home-fill" data-ink="faint" />
        )
      }),
    )}
  </Figure>
)

/* K5 with crop marks round it: ready to print, at any size. */
const K5 = Array.from({ length: 5 }, (_, i) => {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5
  return { x: 60 + 27 * Math.cos(angle), y: 43 + 27 * Math.sin(angle) }
})

const ExportFigure = () => (
  <Figure>
    <polygon points={K5.map((p) => `${p.x},${p.y}`).join(' ')} className="gz-home-fill" data-ink="yellow" />
    {K5.flatMap((p, i) =>
      K5.slice(i + 1).map((q, j) => (
        <line key={`${i}-${j}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="gz-home-ink-line" />
      )),
    )}
    {K5.map((p, i) => (
      <circle key={i} cx={p.x} cy={p.y} r="3" className="gz-home-fill" data-ink="ink" />
    ))}
    <path
      d="M22 4v10M12 14h10M98 4v10M98 14h10M22 76v-10M12 66h10M98 76v-10M98 66h10"
      className="gz-home-ink-line"
      data-thin
    />
  </Figure>
)

/* A page in a browser window, with a figure drawn inside it. */
const LocalFigure = () => (
  <Figure>
    <rect x="20" y="6" width="80" height="68" className="gz-home-ink-line" fill="none" />
    <line x1="20" y1="18" x2="100" y2="18" className="gz-home-ink-line" />
    <circle cx="27" cy="12" r="2" className="gz-home-fill" data-ink="red" />
    <circle cx="34" cy="12" r="2" className="gz-home-fill" data-ink="yellow" />
    <circle cx="41" cy="12" r="2" className="gz-home-fill" data-ink="blue" />
    <polygon points="60,28 80,62 40,62" className="gz-home-fill" data-ink="red" />
    <line x1="40" y1="62" x2="80" y2="62" className="gz-home-stroke" data-ink="blue" />
    <circle cx="60" cy="28" r="3" className="gz-home-fill" data-ink="ink" />
    <circle cx="80" cy="62" r="3" className="gz-home-fill" data-ink="ink" />
    <circle cx="40" cy="62" r="3" className="gz-home-fill" data-ink="ink" />
  </Figure>
)

/* A betweenness lens: the vertex most paths run through is largest and
   hottest, the leaves smallest. */
const LENS_AT: [number, number, number, string][] = [
  [60, 40, 9, 'red'],
  [34, 40, 6.5, 'yellow'],
  [86, 40, 6.5, 'yellow'],
  [12, 20, 3.5, 'ink'],
  [12, 60, 3.5, 'ink'],
  [108, 20, 3.5, 'ink'],
  [108, 60, 3.5, 'ink'],
]
const LENS_EDGES: [number, number][] = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]]

const LensFigure = () => (
  <Figure>
    {LENS_EDGES.map(([a, b]) => (
      <line
        key={`${a}${b}`}
        x1={LENS_AT[a]![0]}
        y1={LENS_AT[a]![1]}
        x2={LENS_AT[b]![0]}
        y2={LENS_AT[b]![1]}
        className="gz-home-ink-line"
      />
    ))}
    {LENS_AT.map(([x, y, r, ink]) => (
      <circle key={`${x}${y}`} cx={x} cy={y} r={r} className="gz-home-fill gz-home-ringed" data-ink={ink} />
    ))}
  </Figure>
)

/* An edge drawn as the spring it becomes, with one end in hand. */
const SPRING = (() => {
  const from = { x: 22, y: 58 }
  const to = { x: 92, y: 24 }
  const turns = 7
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  const nx = -dy / length
  const ny = dx / length
  const points = [`${from.x},${from.y}`]
  for (let i = 1; i < turns * 2; i++) {
    const t = 0.12 + (0.76 * i) / (turns * 2)
    const side = i % 2 ? 6 : -6
    points.push(`${(from.x + dx * t + nx * side).toFixed(1)},${(from.y + dy * t + ny * side).toFixed(1)}`)
  }
  points.push(`${to.x},${to.y}`)
  return { from, to, points: points.join(' ') }
})()

const SpringFigure = () => (
  <Figure>
    <polyline points={SPRING.points} className="gz-home-ink-line" fill="none" />
    <path d="M103 14a16 16 0 0 1 4 14M109 8a24 24 0 0 1 6 22" className="gz-home-ink-line" data-thin fill="none" />
    <circle cx={SPRING.from.x} cy={SPRING.from.y} r="5" className="gz-home-fill" data-ink="ink" />
    <circle cx={SPRING.to.x} cy={SPRING.to.y} r="7" className="gz-home-fill gz-home-ringed" data-ink="red" />
  </Figure>
)

/* The Petersen graph, which the display knows by name. */
const PETERSEN = Array.from({ length: 5 }, (_, i) => {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5
  return {
    outer: { x: 60 + 33 * Math.cos(angle), y: 42 + 33 * Math.sin(angle) },
    inner: { x: 60 + 15 * Math.cos(angle), y: 42 + 15 * Math.sin(angle) },
  }
})

const NameFigure = () => (
  <Figure>
    {PETERSEN.map((p, i) => {
      const next = PETERSEN[(i + 1) % 5]!
      const skip = PETERSEN[(i + 2) % 5]!
      return (
        <g key={i}>
          <line x1={p.outer.x} y1={p.outer.y} x2={next.outer.x} y2={next.outer.y} className="gz-home-ink-line" />
          <line x1={p.inner.x} y1={p.inner.y} x2={skip.inner.x} y2={skip.inner.y} className="gz-home-ink-line" />
          <line x1={p.outer.x} y1={p.outer.y} x2={p.inner.x} y2={p.inner.y} className="gz-home-ink-line" />
        </g>
      )
    })}
    {PETERSEN.map((p, i) => (
      <g key={i}>
        <circle cx={p.outer.x} cy={p.outer.y} r="3.4" className="gz-home-fill" data-ink="red" />
        <circle cx={p.inner.x} cy={p.inner.y} r="3.4" className="gz-home-fill" data-ink="red" />
      </g>
    ))}
  </Figure>
)

/* Three conditions, two of their lamps lit. */
const ChallengeFigure = () => (
  <Figure>
    {[20, 40, 60].map((y, i) => (
      <g key={y}>
        {i < 2 ? (
          <circle cx="26" cy={y} r="5.5" className="gz-home-fill gz-home-ringed" data-ink="red" />
        ) : (
          <circle cx="26" cy={y} r="5.5" className="gz-home-ink-line" fill="none" />
        )}
        <line x1="42" y1={y} x2={[102, 88, 96][i]} y2={y} className="gz-home-stroke" data-ink={i < 2 ? 'blue' : 'yellow'} />
      </g>
    ))}
  </Figure>
)

const DEFINITIONS: { title: string; line: ReactNode; figure: ReactNode }[] = [
  { title: 'Algorithms', line: ALGORITHMS, figure: <BfsFigure /> },
  {
    title: 'Lenses',
    line: 'Colour and size the vertices by degree, eccentricity, closeness or betweenness, with the value beside each one.',
    figure: <LensFigure />,
  },
  {
    title: 'Springs',
    line: 'Switch them on and every edge pulls while every pair of vertices pushes. Drag one vertex and the drawing rearranges itself.',
    figure: <SpringFigure />,
  },
  {
    title: 'Names',
    line: 'Draw the Petersen graph, K₃,₃, a wheel or a hypercube and the display says so, proved by an isomorphism check.',
    figure: <NameFigure />,
  },
  {
    title: 'Challenges',
    line: 'Sixteen drawing puzzles, checked as you draw. Each condition has a lamp that lights the moment it holds.',
    figure: <ChallengeFigure />,
  },
  {
    title: 'Hard problems',
    line: 'Chromatic number, maximum clique and Hamiltonian cycles are exact on small graphs. Past the limit you get bounds or “not computed”, not a guess.',
    figure: <BoundsFigure />,
  },
  {
    title: 'Matrices',
    line: 'Adjacency, degree, Laplacian, incidence and distance matrices, with eigenvalues. Copy any of them as LaTeX.',
    figure: <MatrixFigure />,
  },
  {
    title: 'Import and export',
    line: 'SVG, PNG and TikZ for the drawing. JSON, CSV, DOT and GraphML for the data.',
    figure: <ExportFigure />,
  },
  {
    title: 'No install',
    line: 'Runs in the browser with no account. Sign in only if you want your graphs saved across devices.',
    figure: <LocalFigure />,
  },
]

export const FeatureGrid = () => (
  <ul className="gz-home-defs">
    {DEFINITIONS.map(({ title, line, figure }) => (
      <li key={title} className="gz-home-def">
        <span className="gz-home-def-fig">{figure}</span>
        <div className="gz-home-def-body">
          <h3 className="gz-home-def-title">{title}</h3>
          <p className="gz-home-def-line">{line}</p>
        </div>
      </li>
    ))}
  </ul>
)
