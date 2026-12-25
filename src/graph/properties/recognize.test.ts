import { describe, expect, it } from 'vitest'
import { Graph } from '../model/graph'
import { docFromEdges } from '../model/builder'
import { generate } from '../generators'
import type { GraphDocument } from '../model/types'
import { girth } from './cycles'
import { analyzePlanarity } from './planarity'
import { chromaticNumber } from './coloring'
import {
  NAMED_GRAPHS,
  gridShape,
  hypercubeShape,
  isomorphic,
  mobiusLadderShape,
  petersenShape,
  prismShape,
  recognize,
  shapeFromEdges,
  type Shape,
} from './recognize'

const docOf = (shape: Shape): GraphDocument => {
  const spec: string[] = []
  for (let i = 0; i < shape.n; i++) spec.push(`v${i}`)
  shape.adj.forEach((list, u) => {
    for (const v of list) if (u < v) spec.push(`v${u}-v${v}`)
  })
  return docFromEdges(spec)
}

/** The same shape with its vertices renumbered, so nothing leans on labels. */
const shuffled = (shape: Shape): Shape => {
  const perm = Array.from({ length: shape.n }, (_, i) => (i * 7 + 3) % shape.n)
  // 7 is coprime to every size used here except multiples of 7.
  const unique = new Set(perm).size === shape.n ? perm : perm.map((_, i) => shape.n - 1 - i)
  const edges: [number, number][] = []
  shape.adj.forEach((list, u) => {
    for (const v of list) if (u < v) edges.push([unique[u]!, unique[v]!])
  })
  return shapeFromEdges(shape.n, edges)
}

const named = (name: string) => NAMED_GRAPHS.find((g) => g.name === name)!.shape
const graphOf = (shape: Shape) => new Graph(docOf(shape))
const edgesOf = (shape: Shape) => shape.adj.reduce((s, l) => s + l.length, 0) / 2
const degreesOf = (shape: Shape) => [...new Set(shape.adj.map((l) => l.length))]
const gen = (id: string, params: Record<string, number>) => new Graph(generate(id, params))

describe('the named graphs are what they say', () => {
  it('builds the Petersen graph', () => {
    const g = graphOf(petersenShape())
    expect([g.order, g.size]).toEqual([10, 15])
    expect(degreesOf(petersenShape())).toEqual([3])
    expect(girth(g).value).toBe(5)
    expect(analyzePlanarity(g).planar).toBe(false)
  })

  it('builds the Heawood graph', () => {
    const shape = named('Heawood graph')
    expect([shape.n, edgesOf(shape)]).toEqual([14, 21])
    expect(degreesOf(shape)).toEqual([3])
    expect(girth(graphOf(shape)).value).toBe(6)
  })

  it('builds the dodecahedron', () => {
    const shape = named('Dodecahedron')
    expect([shape.n, edgesOf(shape)]).toEqual([20, 30])
    expect(degreesOf(shape)).toEqual([3])
    expect(girth(graphOf(shape)).value).toBe(5)
    expect(analyzePlanarity(graphOf(shape)).planar).toBe(true)
  })

  it('builds the icosahedron', () => {
    const shape = named('Icosahedron')
    expect([shape.n, edgesOf(shape)]).toEqual([12, 30])
    expect(degreesOf(shape)).toEqual([5])
    expect(analyzePlanarity(graphOf(shape)).planar).toBe(true)
  })

  it('builds the octahedron', () => {
    const shape = named('Octahedron')
    expect([shape.n, edgesOf(shape)]).toEqual([6, 12])
    expect(degreesOf(shape)).toEqual([4])
  })

  it('builds the Grötzsch graph', () => {
    const shape = named('Grötzsch graph')
    expect([shape.n, edgesOf(shape)]).toEqual([11, 20])
    const g = graphOf(shape)
    expect(girth(g).value).toBe(4)
    expect(chromaticNumber(g).value).toMatchObject({ lower: 4, upper: 4, exact: true })
  })
})

describe('isomorphic', () => {
  it('matches a graph with a renumbering of itself', () => {
    for (const shape of [petersenShape(), hypercubeShape(4), gridShape(3, 4), named('Dodecahedron')]) {
      expect(isomorphic(shape, shuffled(shape))).toBe(true)
    }
  })

  it('tells apart graphs with the same degrees', () => {
    // Both 3-regular on 10 vertices with 15 edges.
    expect(isomorphic(petersenShape(), prismShape(5))).toBe(false)
    // Both 3-regular on 8 vertices: the cube is bipartite, the Wagner graph is not.
    expect(isomorphic(hypercubeShape(3), mobiusLadderShape(4))).toBe(false)
    // C6 against two triangles.
    const hexagon = shapeFromEdges(6, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]])
    const triangles = shapeFromEdges(6, [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3]])
    expect(isomorphic(hexagon, triangles)).toBe(false)
  })

  it('reports when it ran out of budget rather than guessing', () => {
    expect(isomorphic(hypercubeShape(5), shuffled(hypercubeShape(5)), 3)).toBeNull()
  })
})

describe('recognize', () => {
  const symbol = (g: Graph) => recognize(g)?.symbol
  const name = (g: Graph) => recognize(g)?.name

  it('names the families the generators make', () => {
    expect(symbol(gen('complete', { n: 5 }))).toBe('K5')
    expect(symbol(gen('cycle', { n: 8 }))).toBe('C8')
    expect(symbol(gen('path', { n: 6 }))).toBe('P6')
    expect(symbol(gen('star', { n: 6 }))).toBe('S6')
    expect(symbol(gen('wheel', { n: 7 }))).toBe('W7')
    expect(symbol(gen('hypercube', { n: 4 }))).toBe('Q4')
    expect(name(gen('hypercube', { n: 3 }))).toBe('Cube')
    expect(name(gen('petersen', {}))).toBe('Petersen graph')
  })

  it('names complete bipartite graphs, smaller part first', () => {
    expect(symbol(new Graph(docFromEdges(['a-x', 'a-y', 'a-z', 'b-x', 'b-y', 'b-z'])))).toBe('K2,3')
    expect(recognize(graphOf(mobiusLadderShape(3)))?.symbol).toBe('K3,3')
  })

  it('prefers the simplest true name', () => {
    expect(symbol(new Graph(docFromEdges(['a-b'])))).toBe('K2')
    expect(symbol(new Graph(docFromEdges(['a-b', 'b-c', 'c-a'])))).toBe('K3')
    expect(symbol(new Graph(docFromEdges(['a-b', 'b-c'])))).toBe('P3')
    expect(symbol(graphOf(gridShape(2, 2)))).toBe('C4')
    expect(symbol(graphOf(prismShape(4)))).toBe('Q3')
  })

  it('names small graphs however they are numbered', () => {
    for (const graph of NAMED_GRAPHS) {
      expect(name(graphOf(shuffled(graph.shape)))).toBe(graph.name)
    }
    expect(name(graphOf(shuffled(prismShape(5))))).toBe('Prism')
    expect(name(graphOf(shuffled(mobiusLadderShape(4))))).toBe('Wagner graph')
    expect(name(graphOf(shuffled(mobiusLadderShape(5))))).toBe('Möbius ladder')
    expect(recognize(graphOf(shuffled(gridShape(3, 4))))).toMatchObject({ name: 'Grid', symbol: '3 × 4' })
    expect(name(graphOf(gridShape(2, 5)))).toBe('Ladder')
  })

  it('gives no name to what it does not know', () => {
    expect(recognize(new Graph(docFromEdges([])))).toBeNull()
    // A path with one extra pendant: a tree, but not a path or a star.
    expect(recognize(new Graph(docFromEdges(['a-b', 'b-c', 'c-d', 'b-e', 'd-f'])))).toBeNull()
    // Two triangles: regular of degree 2 but not one cycle.
    expect(recognize(new Graph(docFromEdges(['a-b', 'b-c', 'c-a', 'd-e', 'e-f', 'f-d'])))).toBeNull()
    expect(recognize(new Graph(docFromEdges(['a->b', 'b->c'], { directed: true })))).toBeNull()
  })

  it('names the empty graph and a single vertex', () => {
    expect(name(new Graph(docFromEdges(['a'])))).toBe('Single vertex')
    expect(name(new Graph(docFromEdges(['a', 'b', 'c'])))).toBe('Empty graph')
  })
})
