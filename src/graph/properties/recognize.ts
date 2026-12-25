import type { Graph } from '../model/graph'

/**
 * Names a drawing: "this is the Petersen graph", "this is K3,3".
 *
 * Families with a simple description (complete graphs, cycles, paths, stars,
 * wheels, complete bipartite graphs) are recognised from that description.
 * Everything else is compared, by an exact isomorphism search, against a
 * candidate built here with the same number of vertices and edges and the
 * same degrees. A name is only ever given when the match is proved; when the
 * search runs out of budget the answer is "not recognised", never a guess.
 */

export interface Recognition {
  /** The name in words: "Petersen graph", "Complete graph". */
  name: string
  /** The usual symbol, when there is one: "K5", "C8", "Q4". */
  symbol?: string
  /** One plain sentence about the graph. */
  note: string
}

/** A simple undirected graph on 0..n-1, as neighbour lists. */
export interface Shape {
  n: number
  adj: number[][]
}

/** Above this, nothing here is worth the search. */
export const RECOGNITION_VERTEX_LIMIT = 128

const ISOMORPHISM_BUDGET = 150_000

export const shapeFromEdges = (n: number, edges: ReadonlyArray<readonly [number, number]>): Shape => {
  const sets = Array.from({ length: n }, () => new Set<number>())
  for (const [a, b] of edges) {
    if (a === b) continue
    sets[a]!.add(b)
    sets[b]!.add(a)
  }
  return { n, adj: sets.map((s) => [...s].sort((x, y) => x - y)) }
}

/** The graph's shape, or null when it is directed or not simple. */
export const shapeOf = (graph: Graph): Shape | null => {
  if (graph.directed || !graph.isSimple()) return null
  const ids = graph.vertexIds
  const index = new Map(ids.map((id, i) => [id, i] as const))
  return shapeFromEdges(
    ids.length,
    graph.edges.map((e) => [index.get(e.source)!, index.get(e.target)!] as const),
  )
}

const edgeCount = (shape: Shape): number => shape.adj.reduce((sum, list) => sum + list.length, 0) / 2

const degrees = (shape: Shape): number[] => shape.adj.map((list) => list.length)

const sortedDegrees = (shape: Shape): string =>
  degrees(shape)
    .sort((a, b) => a - b)
    .join(',')

const isConnected = (shape: Shape): boolean => {
  if (shape.n === 0) return true
  const seen = new Uint8Array(shape.n)
  const stack = [0]
  seen[0] = 1
  let count = 1
  while (stack.length) {
    const u = stack.pop()!
    for (const v of shape.adj[u]!) {
      if (!seen[v]) {
        seen[v] = 1
        count++
        stack.push(v)
      }
    }
  }
  return count === shape.n
}

/**
 * Exact isomorphism by backtracking. Vertices of `a` are placed in an order
 * that keeps each new one adjacent to those already placed, so a wrong start
 * fails within a step or two. Returns null when the budget runs out.
 */
export const isomorphic = (a: Shape, b: Shape, budget = ISOMORPHISM_BUDGET): boolean | null => {
  if (a.n !== b.n) return false
  if (edgeCount(a) !== edgeCount(b)) return false
  if (sortedDegrees(a) !== sortedDegrees(b)) return false
  const n = a.n
  if (n === 0) return true

  const degA = degrees(a)
  const degB = degrees(b)
  // The sorted degrees of each vertex's neighbours: a cheap second invariant.
  const signature = (shape: Shape, deg: number[]) =>
    shape.adj.map((list) =>
      list
        .map((v) => deg[v]!)
        .sort((x, y) => x - y)
        .join(','),
    )
  const sigA = signature(a, degA)
  const sigB = signature(b, degB)

  const hasB = b.adj.map((list) => new Set(list))
  const hasA = a.adj.map((list) => new Set(list))

  // Placement order: breadth-first from the rarest kind of vertex, piece by piece.
  const order: number[] = []
  const queued = new Uint8Array(n)
  const rarity = new Map<string, number>()
  for (let i = 0; i < n; i++) rarity.set(sigA[i]!, (rarity.get(sigA[i]!) ?? 0) + 1)
  const starts = Array.from({ length: n }, (_, i) => i).sort(
    (x, y) => rarity.get(sigA[x]!)! - rarity.get(sigA[y]!)! || degA[y]! - degA[x]!,
  )
  for (const start of starts) {
    if (queued[start]) continue
    queued[start] = 1
    const queue = [start]
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head]!
      order.push(u)
      for (const v of a.adj[u]!) {
        if (!queued[v]) {
          queued[v] = 1
          queue.push(v)
        }
      }
    }
  }

  const image = new Int32Array(n).fill(-1)
  const used = new Uint8Array(n)
  let steps = 0
  let exhausted = false

  const place = (k: number): boolean => {
    if (k === n) return true
    const u = order[k]!
    for (let w = 0; w < n; w++) {
      if (used[w] || degB[w] !== degA[u] || sigB[w] !== sigA[u]) continue
      if (++steps > budget) {
        exhausted = true
        return false
      }
      let fits = true
      for (let j = 0; j < k; j++) {
        const placed = order[j]!
        if (hasA[u]!.has(placed) !== hasB[w]!.has(image[placed]!)) {
          fits = false
          break
        }
      }
      if (!fits) continue
      image[u] = w
      used[w] = 1
      if (place(k + 1)) return true
      image[u] = -1
      used[w] = 0
      if (exhausted) return false
    }
    return false
  }

  const found = place(0)
  if (found) return true
  return exhausted ? null : false
}

/* ------------------------------------------------------------------ */
/* Candidates                                                          */
/* ------------------------------------------------------------------ */

const pairs = (list: ReadonlyArray<readonly [number, number]>) => list

export const hypercubeShape = (dimension: number): Shape => {
  const n = 1 << dimension
  const edges: [number, number][] = []
  for (let v = 0; v < n; v++) {
    for (let bit = 0; bit < dimension; bit++) {
      const w = v ^ (1 << bit)
      if (v < w) edges.push([v, w])
    }
  }
  return shapeFromEdges(n, edges)
}

export const gridShape = (rows: number, cols: number): Shape => {
  const edges: [number, number][] = []
  const at = (r: number, c: number) => r * cols + c
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols) edges.push([at(r, c), at(r, c + 1)])
      if (r + 1 < rows) edges.push([at(r, c), at(r + 1, c)])
    }
  }
  return shapeFromEdges(rows * cols, edges)
}

/** Two copies of the cycle Ck joined rung by rung. */
export const prismShape = (k: number): Shape => {
  const edges: [number, number][] = []
  for (let i = 0; i < k; i++) {
    edges.push([i, (i + 1) % k], [k + i, k + ((i + 1) % k)], [i, k + i])
  }
  return shapeFromEdges(2 * k, edges)
}

/** The cycle C2k with every vertex joined to the one opposite. */
export const mobiusLadderShape = (k: number): Shape => {
  const n = 2 * k
  const edges: [number, number][] = []
  for (let i = 0; i < n; i++) edges.push([i, (i + 1) % n])
  for (let i = 0; i < k; i++) edges.push([i, i + k])
  return shapeFromEdges(n, edges)
}

/** A cubic graph from LCF notation: a cycle plus one chord per vertex. */
const lcfShape = (n: number, jumps: readonly number[]): Shape => {
  const edges: [number, number][] = []
  for (let i = 0; i < n; i++) {
    edges.push([i, (i + 1) % n])
    const jump = jumps[i % jumps.length]!
    edges.push([i, (((i + jump) % n) + n) % n])
  }
  return shapeFromEdges(n, edges)
}

export const petersenShape = (): Shape => {
  const edges: [number, number][] = []
  for (let i = 0; i < 5; i++) {
    edges.push([i, (i + 1) % 5], [5 + i, 5 + ((i + 2) % 5)], [i, 5 + i])
  }
  return shapeFromEdges(10, edges)
}

const octahedronShape = (): Shape => {
  const edges: [number, number][] = []
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      // Everything except the three pairs of opposite corners.
      if (Math.floor(i / 2) !== Math.floor(j / 2)) edges.push([i, j])
    }
  }
  return shapeFromEdges(6, edges)
}

const icosahedronShape = (): Shape => {
  // A top and a bottom corner, and two rings of five between them.
  const edges: [number, number][] = []
  for (let i = 0; i < 5; i++) {
    const upper = 1 + i
    const lower = 6 + i
    edges.push([0, upper], [11, lower])
    edges.push([upper, 1 + ((i + 1) % 5)], [lower, 6 + ((i + 1) % 5)])
    edges.push([upper, lower], [upper, 6 + ((i + 1) % 5)])
  }
  return shapeFromEdges(12, edges)
}

const grotzschShape = (): Shape => {
  // The Mycielskian of C5: the cycle 0..4, a shadow 5..9 of it, and an apex.
  const edges: [number, number][] = []
  for (let i = 0; i < 5; i++) {
    edges.push([i, (i + 1) % 5])
    edges.push([5 + i, (i + 1) % 5], [5 + i, (i + 4) % 5])
    edges.push([10, 5 + i])
  }
  return shapeFromEdges(11, edges)
}

interface Named {
  name: string
  symbol?: string
  note: string
  shape: Shape
}

/** Small graphs with a name of their own. Checked in this order. */
export const NAMED_GRAPHS: Named[] = [
  {
    name: 'Diamond',
    note: 'K4 with one edge removed: two triangles sharing an edge.',
    shape: shapeFromEdges(4, pairs([[0, 1], [0, 2], [1, 2], [1, 3], [2, 3]])),
  },
  {
    name: 'Paw',
    note: 'A triangle with one pendant vertex.',
    shape: shapeFromEdges(4, pairs([[0, 1], [1, 2], [2, 0], [0, 3]])),
  },
  {
    name: 'Bull',
    note: 'A triangle with a pendant vertex on two of its corners.',
    shape: shapeFromEdges(5, pairs([[0, 1], [1, 2], [2, 0], [0, 3], [1, 4]])),
  },
  {
    name: 'Butterfly',
    note: 'Two triangles sharing one vertex. Eulerian, but not Hamiltonian.',
    shape: shapeFromEdges(5, pairs([[0, 1], [1, 2], [2, 0], [0, 3], [3, 4], [4, 0]])),
  },
  {
    name: 'House',
    note: 'A square with a triangle on top.',
    shape: shapeFromEdges(5, pairs([[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 4]])),
  },
  {
    name: 'Octahedron',
    symbol: 'K2,2,2',
    note: 'K6 without a perfect matching: the skeleton of the octahedron.',
    shape: octahedronShape(),
  },
  {
    name: 'Petersen graph',
    note: '3-regular on 10 vertices with girth 5: the standard counterexample.',
    shape: petersenShape(),
  },
  {
    name: 'Grötzsch graph',
    note: 'The smallest triangle-free graph that needs four colours.',
    shape: grotzschShape(),
  },
  {
    name: 'Icosahedron',
    note: 'The skeleton of the icosahedron: 5-regular and planar.',
    shape: icosahedronShape(),
  },
  {
    name: 'Heawood graph',
    note: 'The smallest 3-regular graph of girth 6.',
    shape: lcfShape(14, [5, -5]),
  },
  {
    name: 'Dodecahedron',
    note: 'The skeleton of the dodecahedron: 3-regular, planar, girth 5.',
    shape: lcfShape(20, [10, 7, 4, -4, -7, 10, -4, 7, -7, 4]),
  },
]

/* ------------------------------------------------------------------ */
/* Recognition                                                         */
/* ------------------------------------------------------------------ */

const completeBipartiteParts = (shape: Shape): [number, number] | null => {
  // Two-colour from vertex 0; complete bipartite means one piece, properly
  // two-coloured, with every cross pair joined.
  const side = new Int8Array(shape.n).fill(-1)
  side[0] = 0
  const queue = [0]
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head]!
    for (const v of shape.adj[u]!) {
      if (side[v] === -1) {
        side[v] = 1 - side[u]!
        queue.push(v)
      } else if (side[v] === side[u]) return null
    }
  }
  if (queue.length !== shape.n) return null
  const left = side.reduce((count, s) => count + (s === 0 ? 1 : 0), 0)
  const right = shape.n - left
  if (edgeCount(shape) !== left * right) return null
  return left <= right ? [left, right] : [right, left]
}

/** The name of the graph, or null when it has none this module knows. */
export const recognize = (graph: Graph): Recognition | null => {
  if (graph.order > RECOGNITION_VERTEX_LIMIT) return null
  const shape = shapeOf(graph)
  if (!shape) return null
  const n = shape.n
  const m = edgeCount(shape)
  if (n === 0) return null
  if (n === 1) return { name: 'Single vertex', symbol: 'K1', note: 'One vertex and no edges.' }
  if (m === 0) {
    return {
      name: 'Empty graph',
      note: `${n} vertices and no edges: the complement of K${n}.`,
    }
  }

  const deg = degrees(shape)
  const least = Math.min(...deg)
  const most = Math.max(...deg)
  const regular = least === most
  const connected = isConnected(shape)

  if (m === (n * (n - 1)) / 2) {
    return {
      name: 'Complete graph',
      symbol: `K${n}`,
      note: `Every pair of the ${n} vertices is joined: ${m} ${m === 1 ? 'edge' : 'edges'}.`,
    }
  }
  if (!connected) return null

  if (regular && most === 2) {
    return {
      name: 'Cycle',
      symbol: `C${n}`,
      note: `One closed walk through all ${n} vertices. ${n % 2 ? 'Odd, so not bipartite.' : 'Even, so bipartite.'}`,
    }
  }
  if (m === n - 1) {
    if (most <= 2) {
      return {
        name: 'Path',
        symbol: `P${n}`,
        note: `${n} vertices in a line, with ${m} edges between them.`,
      }
    }
    if (most === n - 1) {
      return {
        name: 'Star',
        symbol: `S${n - 1}`,
        note: `One centre joined to ${n - 1} leaves, also written K1,${n - 1}.`,
      }
    }
  }

  const parts = completeBipartiteParts(shape)
  if (parts) {
    return {
      name: 'Complete bipartite graph',
      symbol: `K${parts[0]},${parts[1]}`,
      note:
        parts[0] === 3 && parts[1] === 3
          ? 'The utility graph: one of the two smallest non-planar graphs.'
          : `Every vertex of one part is joined to every vertex of the other: ${m} edges.`,
    }
  }

  // A wheel: one hub joined to everything, and the rest forming a cycle.
  if (n >= 5 && m === 2 * (n - 1)) {
    const hubs = deg.filter((d) => d === n - 1).length
    const rim = deg.filter((d) => d === 3).length
    if (hubs === 1 && rim === n - 1) {
      const hub = deg.indexOf(n - 1)
      const keep = Array.from({ length: n }, (_, i) => i).filter((i) => i !== hub)
      const renumber = new Map(keep.map((v, i) => [v, i] as const))
      const rimEdges: [number, number][] = []
      for (const u of keep) {
        for (const v of shape.adj[u]!) {
          if (v !== hub && u < v) rimEdges.push([renumber.get(u)!, renumber.get(v)!])
        }
      }
      if (isConnected(shapeFromEdges(n - 1, rimEdges))) {
        return {
          name: 'Wheel',
          symbol: `W${n - 1}`,
          note: `A hub joined to every vertex of the cycle C${n - 1}.`,
        }
      }
    }
  }

  // The rest are proved by isomorphism against a candidate of the same size.
  const matches = (candidate: Shape) => isomorphic(shape, candidate) === true

  if (regular) {
    const dimension = Math.log2(n)
    if (Number.isInteger(dimension) && most === dimension && dimension >= 3) {
      if (matches(hypercubeShape(dimension))) {
        return {
          name: dimension === 3 ? 'Cube' : 'Hypercube',
          symbol: `Q${dimension}`,
          note: `Vertices are the ${n} binary words of length ${dimension}; edges join words that differ in one place.`,
        }
      }
    }
  }

  for (const named of NAMED_GRAPHS) {
    if (named.shape.n !== n || edgeCount(named.shape) !== m) continue
    if (matches(named.shape)) return { name: named.name, symbol: named.symbol, note: named.note }
  }

  if (regular && most === 3 && n % 2 === 0 && n >= 6) {
    const k = n / 2
    if (matches(prismShape(k))) {
      return {
        name: 'Prism',
        note: `Two copies of C${k} joined rung by rung.`,
      }
    }
    if (k >= 4 && matches(mobiusLadderShape(k))) {
      return {
        name: k === 4 ? 'Wagner graph' : 'Möbius ladder',
        note: `The cycle C${n} with every vertex joined to the one opposite.`,
      }
    }
  }

  // A grid Pr × Pc: at most four corners of degree 2, nothing above degree 4.
  if (least === 2 && most <= 4 && n <= 100) {
    for (let rows = 2; rows * rows <= n; rows++) {
      if (n % rows) continue
      const cols = n / rows
      if (m !== 2 * rows * cols - rows - cols) continue
      if (matches(gridShape(rows, cols))) {
        return {
          name: rows === 2 ? 'Ladder' : 'Grid',
          symbol: `${rows} × ${cols}`,
          note: `The product of the paths P${rows} and P${cols}.`,
        }
      }
    }
  }

  return null
}
