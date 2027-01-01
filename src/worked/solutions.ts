/**
 * Worked solutions: the whole argument for an answer, written out step by step
 * the way it would be on paper, for the graph someone drew.
 *
 * The server writes these (`api/solution.ts`), because the full text is what a
 * Pro pass buys. This module is therefore pure: a graph in, text out, with no
 * browser, no React and no network. Every claim comes from the analysis code
 * the workbench runs, and where that code searched rather than proved, the
 * text says so.
 */
import { Graph } from '../graph/model/graph'
import type { EdgeId, GraphDocument, VertexId } from '../graph/model/types'
import { maximumClique } from '../graph/properties/cliques'
import { chromaticNumber } from '../graph/properties/coloring'
import { analyzeEulerian } from '../graph/properties/cycles'
import { hasNegativeWeights } from '../graph/properties/distance'
import { analyzePlanarity } from '../graph/properties/planarity'
import { analyzeBipartite } from '../graph/properties/structure'
import { connectedComponents } from '../graph/properties/traversal'

export const TOPICS = [
  { id: 'bipartite', name: 'Is it bipartite?' },
  { id: 'eulerian', name: 'Does it have an Eulerian path?' },
  { id: 'chromatic', name: 'What is its chromatic number?' },
  { id: 'planar', name: 'Is it planar?' },
  { id: 'dijkstra', name: 'Shortest paths (Dijkstra)' },
  { id: 'mst', name: 'Minimum spanning tree (Kruskal)' },
] as const

export type TopicId = (typeof TOPICS)[number]['id']

export const isTopic = (value: unknown): value is TopicId =>
  TOPICS.some((topic) => topic.id === value)

/** Past this a written solution stops being something anyone would read. */
export const WORKED_VERTEX_LIMIT = 30
export const WORKED_EDGE_LIMIT = 200

/** What the figure beside a step marks. */
export interface Figure {
  classes?: Record<VertexId, number>
  edges?: EdgeId[]
}

export interface WorkedStep {
  title: string
  text: string
  table?: { head: string[]; rows: string[][] }
  figure?: Figure
}

export interface WorkedSolution {
  topic: TopicId
  question: string
  answer: string
  steps: WorkedStep[]
}

export type WorkedResult = { ok: true; solution: WorkedSolution } | { ok: false; reason: string }

const num = (value: number): string =>
  Number.isFinite(value) ? String(Math.round(value * 1e4) / 1e4) : '∞'

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const names = (graph: Graph, ids: readonly VertexId[]): string => graph.labels(ids).join(', ') || 'none'

const edgeName = (graph: Graph, id: EdgeId): string => {
  const e = graph.edge(id)!
  return `${graph.label(e.source)}${graph.directed ? ' → ' : '–'}${graph.label(e.target)}`
}

/** The graph with arrows, loops and repeated edges taken off. */
const simplified = (graph: Graph): Graph => {
  const seen = new Set<string>()
  const edges = graph.edges.filter((e) => {
    if (e.source === e.target) return false
    const key = [e.source, e.target].sort().join(' ')
    return seen.has(key) ? false : Boolean(seen.add(key))
  })
  return new Graph({
    vertices: [...graph.vertices],
    edges: edges.map((e) => ({ ...e })),
    directed: false,
    weighted: false,
  })
}

type Writer = (graph: Graph, source: VertexId) => Omit<WorkedSolution, 'topic'> | string

/* ------------------------------------------------------------------ */

const bipartite: Writer = (graph) => {
  const question = 'Can the vertices be split into two sets so that every edge joins one set to the other?'
  const { isBipartite, oddCycle } = analyzeBipartite(graph)
  const intro: WorkedStep = {
    title: 'What has to be shown',
    text: `A graph is bipartite when its vertices split into two sides and no edge has both ends on the same side. Try to build the split: put one vertex on side 1, its neighbours on side 2, their neighbours on side 1, and so on. Once the first vertex is placed, every other placement in its component is forced, so if this fails nothing else can work.${graph.directed ? ' The direction of the edges does not matter here.' : ''}`,
  }

  const loop = graph.selfLoops()[0]
  if (loop) {
    const at = graph.label(graph.edge(loop)!.source)
    return {
      question,
      answer: 'No, it is not bipartite.',
      steps: [
        intro,
        {
          title: 'Look for an edge that cannot be split',
          text: `There is a loop at ${at}. Both of its ends are ${at}, so they are on the same side wherever ${at} is put.`,
          figure: { edges: [loop] },
        },
        { title: 'Conclusion', text: 'One edge that can never cross is enough. The graph is not bipartite.' },
      ],
    }
  }

  const side = new Map<VertexId, number>()
  const rows: string[][] = []
  for (const start of graph.vertexIds) {
    if (side.has(start)) continue
    side.set(start, 0)
    rows.push([graph.label(start), '1', 'starts a component'])
    const queue = [start]
    for (let i = 0; i < queue.length; i++) {
      const v = queue[i]!
      for (const { to } of graph.neighbors(v)) {
        if (side.has(to)) continue
        side.set(to, 1 - side.get(v)!)
        queue.push(to)
        rows.push([graph.label(to), String(side.get(to)! + 1), `next to ${graph.label(v)}, on side ${side.get(v)! + 1}`])
      }
    }
  }
  const classes = Object.fromEntries(side)
  const placing: WorkedStep = {
    title: 'Place the vertices',
    text: 'Work outwards from the first vertex, giving each new vertex the side its neighbour is not on.',
    table: { head: ['Vertex', 'Side', 'Why'], rows },
    figure: { classes },
  }

  if (isBipartite) {
    const sides = [0, 1].map((s) => graph.vertexIds.filter((id) => side.get(id) === s))
    return {
      question,
      answer: 'Yes, it is bipartite.',
      steps: [
        intro,
        placing,
        {
          title: 'Check every edge',
          text:
            graph.size === 0
              ? 'There are no edges, so there is nothing to break the split.'
              : 'The split only works if every edge has one end on each side. It does:',
          table: graph.size
            ? {
                head: ['Edge', 'Sides'],
                rows: graph.edges.map((e) => [
                  edgeName(graph, e.id),
                  `${side.get(e.source)! + 1} and ${side.get(e.target)! + 1}`,
                ]),
              }
            : undefined,
          figure: { classes },
        },
        {
          title: 'Conclusion',
          text: `Side 1 is {${names(graph, sides[0]!)}} and side 2 is {${names(graph, sides[1]!)}}. No edge stays inside a side, so the graph is bipartite.`,
          figure: { classes },
        },
      ],
    }
  }

  const bad = graph.edges.find((e) => side.get(e.source) === side.get(e.target))!
  const cycle = oddCycle!
  const around = [...graph.labels(cycle.vertexIds), graph.label(cycle.vertexIds[0]!)].join(' – ')
  const length = cycle.vertexIds.length
  return {
    question,
    answer: 'No, it is not bipartite.',
    steps: [
      intro,
      placing,
      {
        title: 'Find the edge that fails',
        text: `The edge ${edgeName(graph, bad.id)} has both ends on side ${side.get(bad.source)! + 1}. The placements were forced, so no other split avoids a clash in this component.`,
        figure: { classes, edges: [bad.id] },
      },
      {
        title: 'Give the odd cycle',
        text: `The clash comes from a cycle of odd length: ${around}, which has ${length} edges. Going round it the sides must alternate, and after an odd number of steps you return to the start on the wrong side.`,
        figure: { edges: cycle.edgeIds },
      },
      {
        title: 'Conclusion',
        text: 'A graph is bipartite exactly when it has no cycle of odd length. This one has such a cycle, so it is not bipartite.',
        figure: { edges: cycle.edgeIds },
      },
    ],
  }
}

/* ------------------------------------------------------------------ */

const eulerian: Writer = (graph) => {
  const question = 'Is there a walk that uses every edge exactly once?'
  if (graph.size === 0) return 'This graph has no edges, so there is no walk to look for. Draw some edges first.'
  const result = analyzeEulerian(graph)
  const active = graph.vertexIds.filter((id) => graph.degree(id) > 0)
  const pieces = connectedComponents(graph).filter((ids) => ids.some((id) => graph.degree(id) > 0))

  const steps: WorkedStep[] = [
    {
      title: 'The test to use',
      text: graph.directed
        ? 'Each time the walk passes through a vertex it arrives on one edge and leaves on another. So with arrows, every vertex needs as many edges in as out. A closed walk (a circuit) needs this everywhere; an open walk (a path) allows one vertex with one extra edge out, where it starts, and one with one extra edge in, where it ends. All the edges must also be in one connected piece.'
        : 'Each time the walk passes through a vertex it uses two edges, one in and one out. So every vertex needs an even degree, except the two ends of an open walk. With no odd vertices there is a closed walk (a circuit), with exactly two there is an open one (a path), and with more there is neither. All the edges must also be in one connected piece.',
    },
    graph.directed
      ? {
          title: 'Compare edges in and out',
          text: `${result.unbalanced.length === 0 ? 'Every vertex balances.' : `These do not balance: ${result.unbalanced.map((u) => graph.label(u.id)).join(', ')}.`}`,
          table: {
            head: ['Vertex', 'In', 'Out', 'Balanced'],
            rows: active.map((id) => [
              graph.label(id),
              String(graph.inDegree(id)),
              String(graph.outDegree(id)),
              graph.inDegree(id) === graph.outDegree(id) ? 'yes' : 'no',
            ]),
          },
        }
      : {
          title: 'Find the degrees',
          text: `Count the edge ends at each vertex; a loop counts twice. ${result.oddVertices.length === 0 ? 'Every degree is even.' : `${count(result.oddVertices.length, 'vertex has', 'vertices have')} odd degree: ${names(graph, result.oddVertices)}.`}`,
          table: {
            head: ['Vertex', 'Degree', 'Odd or even'],
            rows: active.map((id) => [
              graph.label(id),
              String(graph.degree(id)),
              graph.degree(id) % 2 ? 'odd' : 'even',
            ]),
          },
          figure: {
            classes: Object.fromEntries(result.oddVertices.map((id) => [id, 0])),
          },
        },
    {
      title: 'Check the edges are connected',
      text:
        pieces.length === 1
          ? 'Every vertex with an edge can be reached from every other, ignoring arrows, so the edges are all in one piece.'
          : `The edges are in ${pieces.length} separate pieces: ${pieces.map((ids) => `{${names(graph, ids)}}`).join(', ')}. A walk cannot jump from one to another.`,
    },
  ]

  if (result.walk && (result.hasCircuit || result.hasTrail)) {
    const { vertexIds, edgeIds } = result.walk
    steps.push(
      {
        title: 'Build the walk',
        text: `${result.hasCircuit ? 'Start anywhere' : `Start at ${graph.label(vertexIds[0]!)}, which has to be an end`} and follow unused edges; whenever you get stuck back where you began, splice in a detour from a vertex that still has unused edges. This gives: ${graph.labels(vertexIds).join(' → ')}.`,
        table: {
          head: ['Step', 'Edge used'],
          rows: edgeIds.map((_, i) => [
            String(i + 1),
            `${graph.label(vertexIds[i]!)} to ${graph.label(vertexIds[i + 1]!)}`,
          ]),
        },
        figure: { edges: edgeIds },
      },
      {
        title: 'Conclusion',
        text: `The walk has ${count(edgeIds.length, 'step')} and the graph has ${count(graph.size, 'edge')}, so each is used once. ${result.hasCircuit ? 'It ends where it began, so it is an Eulerian circuit.' : 'It ends somewhere else, so it is an Eulerian path, and the degrees rule out a circuit.'}`,
      },
    )
  } else {
    steps.push({ title: 'Conclusion', text: `${result.reason} So no walk uses every edge exactly once.` })
  }
  return {
    question,
    answer: result.hasCircuit
      ? 'Yes, it has an Eulerian circuit.'
      : result.hasTrail
        ? 'It has an Eulerian path, but no circuit.'
        : 'No, it has neither a path nor a circuit.',
    steps,
  }
}

/* ------------------------------------------------------------------ */

const chromatic: Writer = (original) => {
  const loop = original.selfLoops()[0]
  if (loop) {
    return `There is a loop at ${original.label(original.edge(loop)!.source)}, so that vertex would need a different colour from itself. No colouring exists.`
  }
  const graph = simplified(original)
  const { lower, upper, exact, coloring } = chromaticNumber(graph).value
  if (!coloring) return 'This graph has no colouring to write out.'
  const clique = maximumClique(graph).value ?? []
  const odd = analyzeBipartite(graph).oddCycle
  const sets = Array.from({ length: coloring.count }, (_, c) =>
    graph.vertexIds.filter((id) => coloring.colors[id] === c),
  )

  const inside = (ids: readonly VertexId[]) =>
    graph.edges.filter((e) => ids.includes(e.source) && ids.includes(e.target)).map((e) => e.id)

  let bound: WorkedStep
  if (upper === 1) {
    bound = { title: 'Why no fewer will do', text: 'There is at least one vertex, and it needs a colour.' }
  } else if (clique.length >= upper) {
    bound = {
      title: 'Why no fewer will do',
      text: `${names(graph, clique)} are all joined to one another. No two of them can share a colour, so at least ${clique.length} colours are needed.`,
      figure: { edges: inside(clique) },
    }
  } else if (upper === 3 && odd) {
    bound = {
      title: 'Why no fewer will do',
      text: `There is an odd cycle: ${[...graph.labels(odd.vertexIds), graph.label(odd.vertexIds[0]!)].join(' – ')}. Two colours would have to alternate round it, and an odd number of steps ends on the colour it started with. So at least 3 colours are needed.`,
      figure: { edges: odd.edgeIds },
    }
  } else if (exact) {
    bound = {
      title: 'Why no fewer will do',
      text: `The largest set of vertices all joined to one another has ${clique.length}, which shows only that ${clique.length} colours are needed. Going from there to ${upper} took an exhaustive search: every way of colouring with ${upper - 1} was tried, up to renaming the colours, and each one failed. That is a proof, but by computer; in an exam you would be expected to argue it by cases.`,
      figure: { edges: inside(clique) },
    }
  } else {
    bound = {
      title: 'How many are certainly needed',
      text: `At least ${lower} colours are needed. This graph is too large to rule out every number between ${lower} and ${upper}, so the exact value is not settled here.`,
      figure: { edges: inside(clique) },
    }
  }

  return {
    question: 'What is the fewest colours that give joined vertices different colours?',
    answer: exact ? `The chromatic number is ${upper}.` : `The chromatic number is between ${lower} and ${upper}.`,
    steps: [
      {
        title: 'What has to be shown',
        text: 'Two things. First, a colouring that works, which shows that many colours are enough. Second, a reason why no smaller number can work. One without the other is not an answer.',
      },
      {
        title: `A colouring with ${count(upper, 'colour')}`,
        text: 'Each row is a set of vertices that get the same colour.',
        table: {
          head: ['Colour', 'Vertices'],
          rows: sets.map((ids, i) => [String(i + 1), names(graph, ids)]),
        },
        figure: { classes: coloring.colors },
      },
      {
        title: 'Check the colouring',
        text: graph.size
          ? 'Every edge must join two different colours. It does:'
          : 'There are no edges, so nothing can clash.',
        table: graph.size
          ? {
              head: ['Edge', 'Colours'],
              rows: graph.edges.map((e) => [
                edgeName(graph, e.id),
                `${coloring.colors[e.source]! + 1} and ${coloring.colors[e.target]! + 1}`,
              ]),
            }
          : undefined,
        figure: { classes: coloring.colors },
      },
      bound,
      {
        title: 'Conclusion',
        text: exact
          ? `${count(upper, 'colour is', 'colours are')} enough, and no fewer will do. The chromatic number is ${upper}.`
          : `The chromatic number is at least ${lower} and at most ${upper}.`,
        figure: { classes: coloring.colors },
      },
    ],
  }
}

/* ------------------------------------------------------------------ */

/**
 * A subgraph that is not planar but would be with any one edge removed. By
 * Kuratowski's theorem that is K5 or K3,3 with some edges subdivided, which is
 * the evidence a written answer needs.
 */
const kuratowski = (graph: Graph): { edges: EdgeId[]; corners: VertexId[]; name: 'K5' | 'K3,3' } | null => {
  const build = (edges: readonly EdgeId[]) => {
    const keep = edges.map((id) => ({ ...graph.edge(id)! }))
    const used = new Set(keep.flatMap((e) => [e.source, e.target]))
    return new Graph({
      vertices: graph.vertices.filter((v) => used.has(v.id)),
      edges: keep,
      directed: false,
      weighted: false,
    })
  }
  let edges = [...graph.edgeIds]
  for (const id of graph.edgeIds) {
    const fewer = edges.filter((other) => other !== id)
    if (analyzePlanarity(build(fewer)).planar === false) edges = fewer
  }
  const core = build(edges)
  const corners = core.vertexIds.filter((id) => core.degree(id) > 2)
  const all = (degree: number) => corners.every((id) => core.degree(id) === degree)
  if (corners.length === 5 && all(4)) return { edges, corners, name: 'K5' }
  if (corners.length === 6 && all(3)) return { edges, corners, name: 'K3,3' }
  return null
}

/** The paths of a subdivision, from corner to corner. */
const pathsBetween = (graph: Graph, edges: readonly EdgeId[], corners: readonly VertexId[]): VertexId[][] => {
  const left = new Set(edges)
  const from = (v: VertexId) =>
    [...left].map((id) => graph.edge(id)!).find((e) => e.source === v || e.target === v)
  const paths: VertexId[][] = []
  for (const corner of corners) {
    for (let edge = from(corner); edge; edge = from(corner)) {
      const path = [corner]
      for (let next: typeof edge | undefined = edge; next; ) {
        left.delete(next.id)
        const at = path[path.length - 1]!
        const to: VertexId = next.source === at ? next.target : next.source
        path.push(to)
        next = corners.includes(to) ? undefined : from(to)
      }
      paths.push(path)
    }
  }
  return paths
}

const planar: Writer = (original) => {
  const graph = simplified(original)
  const { planar: isPlanar } = analyzePlanarity(graph)
  if (isPlanar === null) return 'This graph is too large to test.'
  const v = graph.order
  const e = graph.size
  const question = 'Can it be drawn in the plane with no two edges crossing?'
  const dropped = original.size !== e
  const steps: WorkedStep[] = [
    {
      title: 'What has to be shown',
      text: `To show a graph is planar, give a drawing with no crossings. To show it is not, either count: a planar graph with 3 or more vertices has at most 3V − 6 edges; or find a copy of K5 or K3,3 inside it, possibly with extra vertices along the edges (Kuratowski’s theorem).${dropped ? ' Loops and repeated edges never cause a crossing, so they are left out.' : ''}`,
    },
  ]
  if (v >= 3) {
    const most = 3 * v - 6
    steps.push({
      title: 'Count the edges',
      text: `Here V = ${v} and E = ${e}, and 3V − 6 = 3 × ${v} − 6 = ${most}. ${e > most ? `${e} is more than ${most}, which no planar graph can have.` : `${e} is no more than ${most}, so this count does not rule it out. Passing it does not prove the graph is planar either.`}`,
      table: { head: ['Vertices', 'Edges', 'Most allowed'], rows: [[String(v), String(e), String(most)]] },
    })
    if (e > most) {
      steps.push({ title: 'Conclusion', text: 'The graph has too many edges to be planar. It is not planar.' })
      return { question, answer: 'No, it is not planar.', steps }
    }
  } else {
    steps.push({
      title: 'Count the vertices',
      text: 'There are fewer than 3 vertices, so at most one edge is left to draw and nothing can cross.',
    })
  }

  if (!isPlanar) {
    const found = kuratowski(graph)
    if (!found) return 'The evidence for this graph could not be written out.'
    const paths = pathsBetween(graph, found.edges, found.corners)
    const extra = paths.some((path) => path.length > 2)
    let sides = ''
    if (found.name === 'K3,3') {
      const first = found.corners[0]!
      const across = new Set(
        paths.filter((p) => p.includes(first) && (p[0] === first || p.at(-1) === first))
          .map((p) => (p[0] === first ? p.at(-1)! : p[0]!)),
      )
      const other = found.corners.filter((id) => across.has(id))
      const same = found.corners.filter((id) => !across.has(id))
      sides = ` The two sides are {${names(graph, same)}} and {${names(graph, other)}}, and each vertex on one side is joined to all three on the other.`
    }
    steps.push(
      {
        title: `Find a ${found.name} inside`,
        text: `Delete edges one at a time, keeping the graph not planar, until no more can go. What is left is ${extra ? `${found.name} with extra vertices along some edges` : `exactly ${found.name}`}. Its corners are ${names(graph, found.corners)}.${sides}`,
        table: {
          head: ['Between', 'Route'],
          rows: paths.map((p) => [
            `${graph.label(p[0]!)} and ${graph.label(p.at(-1)!)}`,
            graph.labels(p).join(' – '),
          ]),
        },
        figure: { edges: found.edges },
      },
      {
        title: 'Conclusion',
        text: `${found.name} cannot be drawn without a crossing, and putting extra vertices along an edge does not change that. A graph that contains one cannot be planar, so this graph is not planar.`,
        figure: { edges: found.edges },
      },
    )
    return { question, answer: 'No, it is not planar.', steps }
  }

  const pieces = connectedComponents(graph).length
  const faces = 1 + pieces - v + e
  steps.push(
    {
      title: 'Show that a drawing exists',
      text: `${e === 0 ? 'With no edges there is nothing to cross.' : 'Start from a cycle, if there is one, and add the rest one path at a time, each inside a region that touches both of its ends. Doing this by computer places every edge without a crossing, so a flat drawing exists. For a written answer, drag the vertices on the canvas until nothing crosses and copy that drawing.'}`,
    },
    {
      title: 'Check with Euler’s formula',
      text: `A flat drawing satisfies V − E + F = 1 + C, where C is the number of connected pieces. Here F = 1 + ${pieces} − ${v} + ${e} = ${faces}. Your drawing should have ${count(faces, 'region')}, counting the outside.`,
      table: {
        head: ['V', 'E', 'C', 'F'],
        rows: [[String(v), String(e), String(pieces), String(faces)]],
      },
    },
    { title: 'Conclusion', text: 'The graph can be drawn with no crossings, so it is planar.' },
  )
  return { question, answer: 'Yes, it is planar.', steps }
}

/* ------------------------------------------------------------------ */

const dijkstra: Writer = (graph, source) => {
  if (hasNegativeWeights(graph)) {
    return 'An edge has a negative weight, so Dijkstra’s algorithm cannot be used here. Bellman-Ford can, and it is in the Algorithms menu.'
  }
  const ids = graph.vertexIds
  const dist = new Map<VertexId, number>(ids.map((id) => [id, Infinity]))
  const via = new Map<VertexId, { from: VertexId; edge: EdgeId }>()
  const done = new Set<VertexId>()
  dist.set(source, 0)
  const cell = (id: VertexId) =>
    `${num(dist.get(id)!)}${via.has(id) ? ` (${graph.label(via.get(id)!.from)})` : ''}`

  const rows: string[][] = [['start', ...ids.map(cell)]]
  const notes: string[][] = []
  for (;;) {
    let next: VertexId | null = null
    for (const id of ids) {
      if (!done.has(id) && dist.get(id)! < (next === null ? Infinity : dist.get(next)!)) next = id
    }
    if (next === null) break
    done.add(next)
    const at = dist.get(next)!
    const changes: string[] = []
    for (const { to, edgeId } of graph.successors(next)) {
      if (done.has(to)) continue
      const through = at + graph.weight(edgeId)
      if (through < dist.get(to)!) {
        changes.push(`${graph.label(to)}: ${num(at)} + ${num(graph.weight(edgeId))} = ${num(through)}, better than ${num(dist.get(to)!)}`)
        dist.set(to, through)
        via.set(to, { from: next, edge: edgeId })
      }
    }
    rows.push([graph.label(next), ...ids.map((id) => (done.has(id) && id !== next ? '·' : cell(id)))])
    notes.push([graph.label(next), num(at), changes.join('; ') || 'nothing improves'])
  }

  const routeTo = (id: VertexId): VertexId[] => {
    const route = [id]
    for (let step = via.get(id); step; step = via.get(step.from)) route.unshift(step.from)
    return route
  }
  const reached = ids.filter((id) => id !== source && done.has(id))
  const missed = ids.filter((id) => !done.has(id))
  const from = graph.label(source)
  const tree = [...via.values()].map((step) => step.edge)
  return {
    question: `What is the shortest distance from ${from} to each vertex?`,
    answer: reached.length
      ? reached.map((id) => `${graph.label(id)} ${num(dist.get(id)!)}`).join(', ')
      : `Nothing can be reached from ${from}.`,
    steps: [
      {
        title: 'Set up',
        text: `Give ${from} the distance 0 and every other vertex ∞. At each turn, settle the unsettled vertex with the smallest distance, then see whether going through it shortens the way to its neighbours.${graph.weighted ? '' : ' This graph has no weights, so every edge counts as 1.'}`,
      },
      {
        title: 'Settle the vertices in turn',
        text: 'Each line is one turn: the vertex settled, its final distance, and what it improves.',
        table: { head: ['Settle', 'Distance', 'Improvements'], rows: notes },
      },
      {
        title: 'The full table',
        text: 'The same turns in the layout usually asked for. A letter in brackets is the vertex the best route so far comes from, and a dot is a vertex already settled.',
        table: { head: ['Settled', ...graph.labels(ids)], rows },
      },
      {
        title: 'Read off the routes',
        text: `Follow the letters in brackets back to ${from}.${missed.length ? ` There is no route to ${names(graph, missed)}.` : ''}`,
        table: {
          head: ['To', 'Distance', 'Route'],
          rows: reached.map((id) => [graph.label(id), num(dist.get(id)!), graph.labels(routeTo(id)).join(' → ')]),
        },
        figure: { edges: tree },
      },
      {
        title: 'Why these are shortest',
        text: 'When a vertex is settled, every other unsettled vertex is at least as far away. Any other route to it would have to pass through one of them first, and no edge has a negative weight, so that route could not be shorter.',
        figure: { edges: tree },
      },
    ],
  }
}

/* ------------------------------------------------------------------ */

const mst: Writer = (graph) => {
  if (graph.directed) {
    return 'Spanning trees are for graphs without arrows. Turn off “Directed” to use this one.'
  }
  const group = new Map<VertexId, VertexId[]>(graph.vertexIds.map((id) => [id, [id]]))
  const order = graph.edges
    .map((e, i) => ({ id: e.id, i }))
    .sort((a, b) => graph.weight(a.id) - graph.weight(b.id) || a.i - b.i)
  const chosen: EdgeId[] = []
  let total = 0
  const rows = order.map(({ id }) => {
    const e = graph.edge(id)!
    const a = group.get(e.source)!
    const b = group.get(e.target)!
    const label = [edgeName(graph, id), num(graph.weight(id))]
    if (a === b) return [...label, 'skip', 'its ends are already connected, so it would make a cycle']
    const why = `joins {${names(graph, a)}} to {${names(graph, b)}}`
    const merged = [...a, ...b]
    for (const v of merged) group.set(v, merged)
    chosen.push(id)
    total += graph.weight(id)
    return [...label, 'take', why]
  })
  const trees = new Set(group.values()).size
  const connected = trees === 1
  const sum = chosen.map((id) => num(graph.weight(id))).join(' + ')
  return {
    question: 'Which edges connect every vertex for the least total weight?',
    answer: connected
      ? `The minimum spanning tree has total weight ${num(total)}.`
      : `There is no spanning tree, because the graph is not connected. The best forest has total weight ${num(total)}.`,
    steps: [
      {
        title: 'The method',
        text: `Kruskal’s algorithm: take the edges from lightest to heaviest, and keep each one unless it would close a cycle.${graph.weighted ? '' : ' This graph has no weights, so every edge counts as 1 and every spanning tree is a minimum one.'} A tree on ${graph.order} vertices has ${graph.order - 1} edges, so stop there.`,
      },
      {
        title: 'Go through the edges in order',
        text: order.length ? 'Edges of equal weight can be taken in either order.' : 'There are no edges.',
        table: order.length ? { head: ['Edge', 'Weight', 'Take it?', 'Why'], rows } : undefined,
        figure: { edges: chosen },
      },
      {
        title: 'Add up the weights',
        text: chosen.length ? `${sum}${chosen.length > 1 ? ` = ${num(total)}` : ''}.` : 'No edges were taken, so the total is 0.',
        table: chosen.length
          ? {
              head: ['Edge', 'Weight'],
              rows: chosen.map((id) => [edgeName(graph, id), num(graph.weight(id))]),
            }
          : undefined,
        figure: { edges: chosen },
      },
      {
        title: 'Conclusion',
        text: connected
          ? `${count(chosen.length, 'edge connects', 'edges connect')} all ${count(graph.order, 'vertex', 'vertices')} with no cycle. Each edge taken was the lightest one joining its group to the rest, so some minimum tree contains it, and the total of ${num(total)} cannot be beaten.`
          : `The graph is in ${trees} separate pieces, so no tree reaches every vertex. These edges connect each piece for the least weight, ${num(total)} in all.`,
        figure: { edges: chosen },
      },
    ],
  }
}

/* ------------------------------------------------------------------ */

const WRITERS: Record<TopicId, Writer> = { bipartite, eulerian, chromatic, planar, dijkstra, mst }

export const workedSolution = (topic: TopicId, doc: GraphDocument, source?: VertexId): WorkedResult => {
  const graph = new Graph(doc)
  if (graph.order === 0) return { ok: false, reason: 'Draw a graph first, then ask for its solution.' }
  if (graph.order > WORKED_VERTEX_LIMIT || graph.size > WORKED_EDGE_LIMIT) {
    return {
      ok: false,
      reason: `Worked solutions stop at ${WORKED_VERTEX_LIMIT} vertices and ${WORKED_EDGE_LIMIT} edges. Past that they are too long to follow.`,
    }
  }
  const from = source !== undefined && graph.hasVertex(source) ? source : graph.vertexIds[0]!
  const written = WRITERS[topic](graph, from)
  return typeof written === 'string'
    ? { ok: false, reason: written }
    : { ok: true, solution: { topic, ...written } }
}
