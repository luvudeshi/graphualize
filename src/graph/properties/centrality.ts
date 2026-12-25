import type { Graph } from '../model/graph'
import type { VertexId } from '../model/types'

/**
 * Per-vertex measures: one number for every vertex, which the screen can
 * turn into a colour. All of them count edges, never weights, so a lens
 * reads the same whether or not the graph is weighted, and all of them
 * follow edge direction on a directed graph.
 */

export type MeasureId = 'degree' | 'eccentricity' | 'closeness' | 'betweenness'

export interface Measure {
  id: MeasureId
  name: string
  /** One sentence saying what the number is. */
  meaning: string
  values: Record<VertexId, number>
  min: number
  max: number
  /** How a value is written on a tag. */
  format: (value: number) => string
}

/** Above this, all-pairs work is too slow to redo on every edit. */
export const MEASURE_VERTEX_LIMIT = 400

export const MEASURE_NAMES: Record<MeasureId, string> = {
  degree: 'Degree',
  eccentricity: 'Eccentricity',
  closeness: 'Closeness',
  betweenness: 'Betweenness',
}

const fixed = (value: number): string => {
  if (Number.isInteger(value)) return String(value)
  const text = value.toFixed(2)
  return text.replace(/\.?0+$/, '') || '0'
}

/** Hop distances from every vertex. `-1` marks an unreachable vertex. */
const hopDistances = (graph: Graph): { ids: VertexId[]; dist: Int32Array[] } => {
  const ids = graph.vertexIds
  const index = new Map(ids.map((id, i) => [id, i] as const))
  const next = ids.map((id) => {
    const seen = new Set<number>()
    for (const inc of graph.successors(id)) {
      const j = index.get(inc.to)
      if (j !== undefined) seen.add(j)
    }
    return [...seen]
  })
  const dist = ids.map((_, source) => {
    const row = new Int32Array(ids.length).fill(-1)
    row[source] = 0
    const queue = [source]
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head]!
      for (const v of next[u]!) {
        if (row[v] === -1) {
          row[v] = row[u]! + 1
          queue.push(v)
        }
      }
    }
    return row
  })
  return { ids, dist }
}

const collect = (
  id: MeasureId,
  meaning: string,
  ids: readonly VertexId[],
  numbers: ArrayLike<number>,
  format: (value: number) => string = fixed,
): Measure => {
  const values: Record<VertexId, number> = {}
  let min = Infinity
  let max = -Infinity
  ids.forEach((vertex, i) => {
    const value = numbers[i]!
    values[vertex] = value
    if (value < min) min = value
    if (value > max) max = value
  })
  if (!ids.length) {
    min = 0
    max = 0
  }
  return { id, name: MEASURE_NAMES[id], meaning, values, min, max, format }
}

const degreeMeasure = (graph: Graph): Measure =>
  collect(
    'degree',
    graph.directed
      ? 'Edges at the vertex, in and out together.'
      : 'Edges at the vertex. A loop counts twice.',
    graph.vertexIds,
    graph.vertexIds.map((id) => graph.degree(id)),
  )

/**
 * The distance to the furthest vertex that can be reached. In a disconnected
 * graph the true eccentricity is infinite everywhere, which would colour
 * nothing, so each vertex is measured inside the part it can reach.
 */
const eccentricityMeasure = (graph: Graph): Measure => {
  const { ids, dist } = hopDistances(graph)
  return collect(
    'eccentricity',
    'Edges to the furthest vertex it can reach. The lowest are the centre.',
    ids,
    dist.map((row) => row.reduce((far, d) => (d > far ? d : far), 0)),
  )
}

/**
 * Closeness in the Wasserman–Faust form, which stays meaningful when the
 * graph is disconnected: (r − 1) / Σd, scaled by (r − 1) / (n − 1), where r
 * counts the vertices reached including the vertex itself.
 */
const closenessMeasure = (graph: Graph): Measure => {
  const { ids, dist } = hopDistances(graph)
  const n = ids.length
  return collect(
    'closeness',
    'How near the vertex is to the others: reciprocal of its average distance.',
    ids,
    dist.map((row) => {
      let reached = 0
      let total = 0
      for (const d of row) {
        if (d > 0) {
          reached++
          total += d
        }
      }
      if (!reached || n < 2) return 0
      return (reached / total) * (reached / (n - 1))
    }),
  )
}

/**
 * Brandes' algorithm: the number of shortest paths between other pairs that
 * pass through the vertex, each pair sharing its count between its shortest
 * paths. An undirected pair is counted once.
 */
const betweennessMeasure = (graph: Graph): Measure => {
  const ids = graph.vertexIds
  const n = ids.length
  const index = new Map(ids.map((id, i) => [id, i] as const))
  const next = ids.map((id) => {
    const seen = new Set<number>()
    for (const inc of graph.successors(id)) {
      const j = index.get(inc.to)
      if (j !== undefined && j !== index.get(id)) seen.add(j)
    }
    return [...seen]
  })
  const score = new Float64Array(n)

  for (let s = 0; s < n; s++) {
    const order: number[] = []
    const before: number[][] = ids.map(() => [])
    const paths = new Float64Array(n)
    const depth = new Int32Array(n).fill(-1)
    paths[s] = 1
    depth[s] = 0
    const queue = [s]
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head]!
      order.push(u)
      for (const v of next[u]!) {
        if (depth[v] === -1) {
          depth[v] = depth[u]! + 1
          queue.push(v)
        }
        if (depth[v] === depth[u]! + 1) {
          paths[v]! += paths[u]!
          before[v]!.push(u)
        }
      }
    }
    const share = new Float64Array(n)
    for (let k = order.length - 1; k >= 0; k--) {
      const w = order[k]!
      for (const u of before[w]!) {
        share[u]! += (paths[u]! / paths[w]!) * (1 + share[w]!)
      }
      if (w !== s) score[w]! += share[w]!
    }
  }

  if (!graph.directed) for (let i = 0; i < n; i++) score[i]! /= 2
  return collect(
    'betweenness',
    'Shortest paths between other pairs that run through the vertex.',
    ids,
    score,
  )
}

/** The measure, or null when the graph is too large to measure on every edit. */
export const measure = (graph: Graph, id: MeasureId): Measure | null => {
  if (graph.order > MEASURE_VERTEX_LIMIT) return null
  switch (id) {
    case 'degree':
      return degreeMeasure(graph)
    case 'eccentricity':
      return eccentricityMeasure(graph)
    case 'closeness':
      return closenessMeasure(graph)
    case 'betweenness':
      return betweennessMeasure(graph)
  }
}

/** Where a value sits between the measure's least and greatest, 0 to 1. */
export const measureLevel = (m: Measure, value: number): number =>
  m.max > m.min ? (value - m.min) / (m.max - m.min) : 0.5
