import { useEditor } from '../state/store'
import { useDebounced } from '../hooks/useDeferred'
import { memoByStructure } from '../graph/cache'
import { recognize } from '../graph/properties/recognize'
import { adjacencySpectrum } from '../graph/properties/spectrum'
import type { Graph } from '../graph/model/graph'
import type { VertexId } from '../graph/model/types'
import '../styles/scope.css'

interface DegreeBar {
  degree: number
  vertexIds: VertexId[]
}

const degreeBars = (graph: Graph): DegreeBar[] => {
  const by = new Map<number, VertexId[]>()
  for (const id of graph.vertexIds) {
    const d = graph.degree(id)
    const list = by.get(d)
    if (list) list.push(id)
    else by.set(d, [id])
  }
  if (!by.size) return []
  const least = Math.min(...by.keys())
  const most = Math.max(...by.keys())
  // Every degree between least and greatest gets a slot while that stays
  // readable; past that only the degrees that occur.
  if (most - least > 16) {
    return [...by.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([degree, vertexIds]) => ({ degree, vertexIds }))
  }
  const bars: DegreeBar[] = []
  for (let d = least; d <= most; d++) bars.push({ degree: d, vertexIds: by.get(d) ?? [] })
  return bars
}

const short = (value: number): string => {
  const rounded = Math.round(value * 100) / 100
  return (Object.is(rounded, -0) ? 0 : rounded).toString().replace('-', '−')
}

const Spectrum = ({ graph }: { graph: Graph }) => {
  const result = memoByStructure('scope:spectrum', graph.displayKey(), () =>
    adjacencySpectrum(graph),
  )
  const spectrum = result.value
  if (!spectrum || !spectrum.symmetric || spectrum.grouped.length === 0) return null
  const groups = spectrum.grouped
  const least = groups[0]!.value
  const most = groups[groups.length - 1]!.value
  const span = most - least || 1
  const tallest = Math.max(...groups.map((g) => g.multiplicity))
  const list = groups
    .map((g) => (g.multiplicity > 1 ? `${short(g.value)} (×${g.multiplicity})` : short(g.value)))
    .join(', ')

  return (
    <div className="gz-wb-scope-row">
      <span className="gz-wb-scope-legend">spectrum</span>
      <svg
        className="gz-wb-scope-spectrum"
        viewBox="0 0 200 26"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Adjacency eigenvalues: ${list}.`}
      >
        <line x1="0" y1="22.5" x2="200" y2="22.5" className="gz-wb-scope-axis" />
        {groups.map((g) => {
          const x = groups.length === 1 ? 100 : 3 + ((g.value - least) / span) * 194
          const height = 5 + (g.multiplicity / tallest) * 15
          return (
            <line
              key={g.value}
              x1={x}
              x2={x}
              y1={22.5}
              y2={22.5 - height}
              className="gz-wb-scope-tick"
            >
              <title>{`${short(g.value)}${g.multiplicity > 1 ? `, ${g.multiplicity} times` : ''}`}</title>
            </line>
          )
        })}
      </svg>
      <span className="gz-wb-scope-ends" aria-hidden="true">
        <span>{short(least)}</span>
        <span>{short(most)}</span>
      </span>
    </div>
  )
}

/**
 * The inspector's display: what the graph is called, when it has a name, and
 * two readings drawn rather than listed — how many vertices have each
 * degree, and where the adjacency eigenvalues fall. A degree's bar is a key:
 * pressing it shows those vertices on the screen.
 */
export const GraphScope = () => {
  const graph = useEditor((s) => s.graph)
  const activeWitness = useEditor((s) => s.activeWitness)
  const setWitness = useEditor((s) => s.setWitness)
  const settled = useDebounced(graph, 160)

  if (graph.order === 0) return null

  const recognition = memoByStructure('scope:name', graph.displayKey(), () => recognize(graph))
  const bars = degreeBars(graph)
  const tallest = Math.max(1, ...bars.map((bar) => bar.vertexIds.length))

  return (
    <section className="gz-lcd gz-wb-scope" aria-label="Graph readout">
      {recognition && (
        <div className="gz-wb-scope-name gz-anim-in" key={`${recognition.name}${recognition.symbol ?? ''}`}>
          <p className="gz-wb-scope-title">
            <span className="gz-led" data-on="true" aria-hidden="true" />
            <span>{recognition.name}</span>
            {recognition.symbol && <span className="gz-wb-scope-symbol">{recognition.symbol}</span>}
          </p>
          <p className="gz-wb-scope-note">{recognition.note}</p>
        </div>
      )}

      <div className="gz-wb-scope-row">
        <span className="gz-wb-scope-legend">degrees</span>
        <div className="gz-wb-scope-bars" role="group" aria-label="Vertices by degree">
          {bars.map((bar) => {
            const count = bar.vertexIds.length
            const rowId = `scope:degree:${bar.degree}`
            const on = activeWitness?.rowId === rowId
            return (
              <button
                key={bar.degree}
                type="button"
                className="gz-wb-scope-bar"
                disabled={count === 0}
                aria-pressed={on}
                aria-label={`Degree ${bar.degree}: ${count} ${count === 1 ? 'vertex' : 'vertices'}`}
                title={`Degree ${bar.degree}: ${count} ${count === 1 ? 'vertex' : 'vertices'}`}
                onClick={() =>
                  setWitness(rowId, {
                    type: 'vertices',
                    vertexIds: bar.vertexIds,
                    caption: `vertices of degree ${bar.degree}`,
                  })
                }
              >
                <span className="gz-wb-scope-count" aria-hidden="true">
                  {count || ''}
                </span>
                <span
                  className="gz-wb-scope-fill"
                  style={{ transform: `scaleY(${count / tallest})` }}
                  aria-hidden="true"
                />
                <span className="gz-wb-scope-degree" aria-hidden="true">
                  {bar.degree}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {!settled.directed && <Spectrum graph={settled} />}
    </section>
  )
}
