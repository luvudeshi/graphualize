import { describe, expect, it } from 'vitest'
import { Graph } from '../model/graph'
import { docFromEdges } from '../model/builder'
import { measure, measureLevel } from './centrality'

const path = new Graph(docFromEdges(['a-b', 'b-c', 'c-d', 'd-e']))
const star = new Graph(docFromEdges(['h-a', 'h-b', 'h-c', 'h-d']))
const id = (g: Graph, label: string) => g.vertices.find((v) => v.label === label)!.id
const at = (g: Graph, m: ReturnType<typeof measure>, label: string) => m!.values[id(g, label)]

describe('measure', () => {
  it('reads degree', () => {
    const m = measure(star, 'degree')
    expect(at(star, m, 'h')).toBe(4)
    expect(at(star, m, 'a')).toBe(1)
    expect([m!.min, m!.max]).toEqual([1, 4])
  })

  it('reads eccentricity, lowest at the centre', () => {
    const m = measure(path, 'eccentricity')
    expect(['a', 'b', 'c', 'd', 'e'].map((l) => at(path, m, l))).toEqual([4, 3, 2, 3, 4])
  })

  it('measures eccentricity inside a piece when the graph is in pieces', () => {
    const g = new Graph(docFromEdges(['a-b', 'b-c', 'x-y']))
    const m = measure(g, 'eccentricity')
    expect(at(g, m, 'a')).toBe(2)
    expect(at(g, m, 'x')).toBe(1)
  })

  it('reads closeness', () => {
    const m = measure(star, 'closeness')
    expect(at(star, m, 'h')).toBe(1)
    // A leaf is 1 from the hub and 2 from the three other leaves.
    expect(at(star, m, 'a')).toBeCloseTo(4 / 7)
  })

  it('reads betweenness', () => {
    const onStar = measure(star, 'betweenness')
    // Every one of the 6 pairs of leaves goes through the hub.
    expect(at(star, onStar, 'h')).toBe(6)
    expect(at(star, onStar, 'a')).toBe(0)
    const onPath = measure(path, 'betweenness')
    expect(['a', 'b', 'c', 'd', 'e'].map((l) => at(path, onPath, l))).toEqual([0, 3, 4, 3, 0])
  })

  it('shares a pair between its shortest paths', () => {
    // On C4 each vertex lies on one of the two shortest paths of one pair.
    const square = new Graph(docFromEdges(['a-b', 'b-c', 'c-d', 'd-a']))
    const m = measure(square, 'betweenness')
    expect(at(square, m, 'a')).toBeCloseTo(0.5)
  })

  it('follows direction on a directed graph', () => {
    const g = new Graph(docFromEdges(['a->b', 'b->c'], { directed: true }))
    const m = measure(g, 'betweenness')
    expect(at(g, m, 'b')).toBe(1)
    expect(at(g, measure(g, 'eccentricity'), 'c')).toBe(0)
  })

  it('formats whole numbers plainly and fractions to two places', () => {
    const m = measure(star, 'closeness')!
    expect(m.format(1)).toBe('1')
    expect(m.format(4 / 7)).toBe('0.57')
    expect(m.format(0.5)).toBe('0.5')
  })

  it('places a value between least and greatest', () => {
    const m = measure(star, 'degree')!
    expect(measureLevel(m, 4)).toBe(1)
    expect(measureLevel(m, 1)).toBe(0)
    const flat = measure(new Graph(docFromEdges(['a-b'])), 'degree')!
    expect(measureLevel(flat, 1)).toBe(0.5)
  })
})
