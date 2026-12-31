/**
 * What the pages' calculators work out. Every answer comes from the analysis
 * code the workbench runs; this module only reads the input and turns a
 * result into something to print and something to draw.
 */
import { exampleById } from '../graph/examples'
import { generate } from '../graph/generators'
import { parseGraphCommand } from '../graph/generators/commands'
import { circleLayout } from '../graph/layout'
import { GraphBuilder, parseEdgeList } from '../graph/model/builder'
import { Graph } from '../graph/model/graph'
import type { EdgeId, GraphDocument, VertexId } from '../graph/model/types'
import { chromaticNumber } from '../graph/properties/coloring'
import { analyzeEulerian, girth } from '../graph/properties/cycles'
import { analyzeDistances, hasNegativeWeights, weightedShortestPaths } from '../graph/properties/distance'
import { hamiltonian } from '../graph/properties/hamiltonian'
import { analyzePlanarity } from '../graph/properties/planarity'
import { analyzeBipartite } from '../graph/properties/structure'
import { connectedComponents } from '../graph/properties/traversal'
import { parseAdjacencyMatrix } from '../graph/serialization/formats'

export type SolverKind =
  | 'chromatic'
  | 'bipartite'
  | 'planar'
  | 'eulerian'
  | 'hamiltonian'
  | 'dijkstra'
  | 'matrix'
  | 'properties'

/** Past this many vertices a page sends the graph to the workbench instead. */
export const PAGE_VERTEX_LIMIT = 40

/** Random graphs come out the same each time, so a page reads the same to everyone. */
const SEED = 20

export type ReadResult = { ok: true; doc: GraphDocument } | { ok: false; reason: string }

const HOW_TO =
  'Type edges such as A-B, B-C, C-A, or a graph by name such as K5, C8, W6, K3,3 or Petersen.'

const readMatrix = (text: string): ReadResult => {
  if (!text.trim()) return { ok: false, reason: 'Paste a square matrix, one row to a line.' }
  try {
    return { ok: true, doc: parseAdjacencyMatrix(text).document }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'That is not a matrix.' }
  }
}

/** Only Dijkstra's question depends on which way an arrow points. */
const keepsDirection = (kind: SolverKind) => kind === 'dijkstra'

const readGraph = (text: string, kind: SolverKind): ReadResult => {
  const input = text.trim()
  if (!input) return { ok: false, reason: HOW_TO }

  if (input.startsWith('example:')) {
    const example = exampleById(input.slice('example:'.length))
    return example ? { ok: true, doc: example.build() } : { ok: false, reason: HOW_TO }
  }

  const command = parseGraphCommand(input)
  if (command) {
    try {
      const doc = generate(command.generatorId, command.params, {
        seed: SEED,
        weights: command.weights,
      })
      return { ok: true, doc }
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : HOW_TO }
    }
  }

  const list = parseEdgeList(input)
  if (!list) return { ok: false, reason: HOW_TO }
  const builder = new GraphBuilder({
    directed: list.arrows && keepsDirection(kind),
    weighted: list.edges.some((edge) => edge.weight !== undefined),
  })
  for (const label of list.labels) builder.addVertex(label)
  for (const edge of list.edges) builder.addEdgeByLabel(edge.source, edge.target, edge.weight)
  const doc = builder.build()
  const spots = circleLayout(doc.vertices.map((v) => v.id))
  for (const vertex of doc.vertices) Object.assign(vertex, spots[vertex.id])
  return { ok: true, doc }
}

export const readInput = (text: string, kind: SolverKind): ReadResult => {
  const result = kind === 'matrix' ? readMatrix(text) : readGraph(text, kind)
  if (result.ok && result.doc.vertices.length > PAGE_VERTEX_LIMIT) {
    return {
      ok: false,
      reason: `That graph has ${result.doc.vertices.length} vertices. This page stops at ${PAGE_VERTEX_LIMIT}; the workbench takes larger ones.`,
    }
  }
  return result
}

export interface Solution {
  /** The answer, in a few words. */
  answer: string
  /** Why it is the answer. */
  reason: string
  rows: { label: string; value: string }[]
  classes?: Record<VertexId, number>
  marked?: Set<EdgeId>
}

/** One edge for each step of a walk, or none where a step has no edge. */
const edgesAlong = (graph: Graph, walk: readonly VertexId[], closed: boolean): Set<EdgeId> => {
  const marked = new Set<EdgeId>()
  const steps = closed ? walk.length : walk.length - 1
  for (let i = 0; i < steps; i++) {
    const a = walk[i]!
    const b = walk[(i + 1) % walk.length]!
    const edge = graph.edges.find(
      (e) => (e.source === a && e.target === b) || (e.source === b && e.target === a),
    )
    if (edge) marked.add(edge.id)
  }
  return marked
}

const size = (graph: Graph) => [
  { label: 'vertices', value: String(graph.order) },
  { label: 'edges', value: String(graph.size) },
]

const number = (value: number) => String(Math.round(value * 1000) / 1000)

const yes = (value: boolean | null) => (value === null ? 'not computed' : value ? 'yes' : 'no')

const colours = (graph: Graph): string => {
  const { lower, upper } = chromaticNumber(graph).value
  if (!Number.isFinite(upper)) return 'undefined'
  return lower === upper ? String(upper) : `${lower} to ${upper}`
}

const solvers: Record<SolverKind, (graph: Graph, source?: string) => Solution> = {
  chromatic: (graph) => {
    const result = chromaticNumber(graph)
    const { coloring } = result.value
    const sets = coloring
      ? Array.from({ length: coloring.count }, (_, colour) => ({
          label: `colour ${colour + 1}`,
          value: graph.labels(graph.vertexIds.filter((id) => coloring.colors[id] === colour)).join(', '),
        }))
      : []
    return {
      answer: `Chromatic number ${colours(graph)}`,
      reason: result.explanation ?? '',
      rows: [...size(graph), ...sets],
      classes: coloring?.colors,
    }
  },

  bipartite: (graph) => {
    const { isBipartite, partition, oddCycle } = analyzeBipartite(graph)
    if (isBipartite && partition) {
      const [left, right] = partition
      return {
        answer: 'Bipartite',
        reason: 'Every edge joins one side to the other, so the vertices split into two sets.',
        rows: [
          ...size(graph),
          { label: 'one side', value: graph.labels(left).join(', ') || 'none' },
          { label: 'other side', value: graph.labels(right).join(', ') || 'none' },
        ],
        classes: Object.fromEntries([...left.map((id) => [id, 0]), ...right.map((id) => [id, 1])]),
      }
    }
    const cycle = oddCycle ? graph.labels(oddCycle.vertexIds) : []
    return {
      answer: 'Not bipartite',
      reason: `It contains a cycle of odd length. Going round it, the sides would have to alternate, and an odd cycle ends on the side it started from.`,
      rows: [...size(graph), { label: 'odd cycle', value: cycle.join(', ') }],
      marked: new Set(oddCycle?.edgeIds),
    }
  },

  planar: (graph) => {
    const { planar, reason } = analyzePlanarity(graph)
    const n = graph.order
    const rows = size(graph)
    if (n >= 3) rows.push({ label: 'most a planar graph can have', value: `${3 * n - 6} edges` })
    if (planar) {
      const pieces = connectedComponents(graph).length
      rows.push({ label: 'faces when drawn flat', value: String(1 + pieces - n + graph.size) })
    }
    return {
      answer: planar === null ? 'Not computed' : planar ? 'Planar' : 'Not planar',
      reason,
      rows,
    }
  },

  eulerian: (graph) => {
    const result = analyzeEulerian(graph)
    const rows = size(graph)
    rows.push({
      label: 'odd degree vertices',
      value: graph.labels(result.oddVertices).join(', ') || 'none',
    })
    if (result.walk && result.walk.edgeIds.length > 0) {
      rows.push({ label: 'walk', value: graph.labels(result.walk.vertexIds).join(' ') })
    }
    return {
      answer: result.hasCircuit
        ? 'Has an Eulerian circuit'
        : result.hasTrail
          ? 'Has an Eulerian path, but no circuit'
          : 'No Eulerian path',
      reason: result.reason,
      rows,
      marked: result.walk ? new Set(result.walk.edgeIds) : undefined,
    }
  },

  hamiltonian: (graph) => {
    const result = hamiltonian(graph)
    const { cycle, path, searched } = result.value
    const rows = size(graph)
    if (cycle) rows.push({ label: 'cycle', value: graph.labels([...cycle, cycle[0]!]).join(' ') })
    else if (path) rows.push({ label: 'path', value: graph.labels(path).join(' ') })
    return {
      answer: cycle
        ? 'Has a Hamiltonian cycle'
        : !searched
          ? 'Not computed'
          : path
            ? 'Has a Hamiltonian path, but no cycle'
            : 'No Hamiltonian path or cycle',
      reason: result.explanation ?? '',
      rows,
      marked: cycle
        ? edgesAlong(graph, cycle, true)
        : path
          ? edgesAlong(graph, path, false)
          : undefined,
    }
  },

  dijkstra: (graph, from) => {
    const source = graph.vertexIds.find((id) => graph.label(id) === from) ?? graph.vertexIds[0]!
    if (hasNegativeWeights(graph)) {
      return {
        answer: 'Dijkstra cannot run here',
        reason:
          'An edge has a negative weight. Dijkstra settles each vertex for good the first time it is nearest, and a negative edge could still shorten a route after that. Bellman-Ford handles this case, and the workbench has it.',
        rows: size(graph),
      }
    }
    const { dist, parent, parentEdge } = weightedShortestPaths(graph, source)
    const route = (to: VertexId): string => {
      const steps = [to]
      while (parent.has(steps[0]!)) steps.unshift(parent.get(steps[0]!)!)
      return graph.labels(steps).join(' ')
    }
    const others = graph.vertexIds.filter((id) => id !== source)
    const missed = others.filter((id) => !dist.has(id))
    return {
      answer: `Shortest paths from ${graph.label(source)}`,
      reason:
        missed.length === 0
          ? 'The highlighted edges are the ones the shortest paths use.'
          : `The highlighted edges are the ones the shortest paths use. There is no route to ${graph.labels(missed).join(', ')}.`,
      rows: others
        .filter((id) => dist.has(id))
        .sort((a, b) => dist.get(a)! - dist.get(b)!)
        .map((id) => ({ label: route(id), value: number(dist.get(id)!) })),
      marked: new Set(parentEdge.values()),
    }
  },

  matrix: (graph) => {
    const degrees = graph.vertexIds.map((id) => graph.degree(id)).sort((a, b) => b - a)
    const pieces = connectedComponents(graph).length
    return {
      answer: `${graph.order} ${graph.order === 1 ? 'vertex' : 'vertices'}, ${graph.size} ${graph.size === 1 ? 'edge' : 'edges'}`,
      reason: graph.directed
        ? 'The matrix is not symmetric, so it is read as a directed graph: row A, column B is the arrow from A to B.'
        : 'The matrix is symmetric, so it is read as an undirected graph.',
      rows: [
        { label: 'weighted', value: yes(graph.weighted) },
        { label: 'components', value: String(pieces) },
        { label: 'degrees', value: degrees.join(', ') },
      ],
    }
  },

  properties: (graph) => {
    const shortest = girth(graph).value
    const { diameter } = analyzeDistances(graph, { useWeights: false })
    const degrees = graph.vertexIds.map((id) => graph.degree(id))
    const least = Math.min(...degrees)
    const most = Math.max(...degrees)
    const euler = analyzeEulerian(graph)
    return {
      answer: '',
      reason: '',
      rows: [
        ...size(graph),
        { label: 'degree', value: least === most ? `${most}, regular` : `${least} to ${most}` },
        { label: 'chromatic number', value: colours(graph) },
        { label: 'girth', value: Number.isFinite(shortest) ? String(shortest) : 'no cycle' },
        { label: 'diameter', value: Number.isFinite(diameter) ? String(diameter) : 'not connected' },
        { label: 'bipartite', value: yes(analyzeBipartite(graph).isBipartite) },
        { label: 'planar', value: yes(analyzePlanarity(graph).planar) },
        { label: 'Hamiltonian cycle', value: yes(hamiltonian(graph).value.cycle !== null) },
        { label: 'Eulerian circuit', value: yes(euler.hasCircuit) },
      ],
    }
  },
}

export const solve = (kind: SolverKind, graph: Graph, source?: string): Solution =>
  solvers[kind](graph, source)
