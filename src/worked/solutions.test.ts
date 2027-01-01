import { describe, expect, it } from 'vitest'
import { generate } from '../graph/generators'
import { parseGraphCommand } from '../graph/generators/commands'
import { exampleById } from '../graph/examples'
import { GraphBuilder } from '../graph/model/builder'
import { Graph } from '../graph/model/graph'
import type { GraphDocument } from '../graph/model/types'
import { chromaticNumber } from '../graph/properties/coloring'
import { weightedShortestPaths } from '../graph/properties/distance'
import { analyzePlanarity } from '../graph/properties/planarity'
import { minimumSpanningForest } from '../graph/properties/spanning'
import { analyzeBipartite } from '../graph/properties/structure'
import { TOPICS, workedSolution, type TopicId } from './solutions'

const byName = (text: string): GraphDocument => {
  const command = parseGraphCommand(text)!
  return generate(command.generatorId, command.params, { seed: 3, weights: command.weights })
}
const petersen = () => exampleById('petersen')!.build()
const solve = (topic: TopicId, doc: GraphDocument, source?: string) => {
  const result = workedSolution(topic, doc, source)
  if (!result.ok) throw new Error(result.reason)
  return result.solution
}
const text = (topic: TopicId, doc: GraphDocument) => JSON.stringify(solve(topic, doc))

/** Random graphs, sparse to dense, so the writers meet shapes nobody picked. */
const random = (n: number, p: number, seed: number, weights = false): GraphDocument => {
  let s = seed * 7919 + 1
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  const b = new GraphBuilder({ directed: false, weighted: weights })
  for (let i = 0; i < n; i++) b.addVertex(`v${i}`)
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (next() < p) b.addEdgeByLabel(`v${i}`, `v${j}`, weights ? 1 + Math.floor(next() * 9) : undefined)
  return b.build()
}
const SAMPLES = Array.from({ length: 60 }, (_, i) => random(4 + (i % 7), 0.2 + (i % 5) * 0.17, i + 1, true))

describe('every topic', () => {
  it('writes something complete for ordinary graphs, and never a blank or broken value', () => {
    for (const { id } of TOPICS) {
      for (const doc of [byName('K5'), byName('C6'), byName('K3,3'), petersen(), ...SAMPLES]) {
        const result = workedSolution(id, doc)
        if (!result.ok) {
          expect(result.reason).toMatch(/\.$/)
          continue
        }
        expect(result.solution.steps.length).toBeGreaterThanOrEqual(3)
        expect(JSON.stringify(result.solution)).not.toMatch(/undefined|NaN|null|\[object/)
      }
    }
  })

  it('declines an empty graph and one too long to read', () => {
    expect(workedSolution('bipartite', { vertices: [], edges: [], directed: false, weighted: false }).ok).toBe(false)
    expect(workedSolution('bipartite', byName('C31')).ok).toBe(false)
  })
})

describe('the answers agree with the analysis, and the evidence holds up', () => {
  it('bipartite: a split with no edge inside, or a cycle of odd length', () => {
    for (const doc of SAMPLES) {
      const graph = new Graph(doc)
      const s = solve('bipartite', doc)
      expect(s.answer.startsWith('Yes')).toBe(analyzeBipartite(graph).isBipartite)
      const last = s.steps.at(-1)!.figure!
      if (last.classes) {
        for (const e of graph.edges) expect(last.classes[e.source]).not.toBe(last.classes[e.target])
      } else expect(last.edges!.length % 2).toBe(1)
    }
  })

  it('chromatic: a proper colouring, and a bound that is really there', () => {
    for (const doc of SAMPLES) {
      const graph = new Graph(doc)
      const s = solve('chromatic', doc)
      const { upper } = chromaticNumber(graph).value
      expect(s.answer).toBe(`The chromatic number is ${upper}.`)
      const colours = s.steps[1]!.figure!.classes!
      for (const e of graph.edges) expect(colours[e.source]).not.toBe(colours[e.target])
    }
    expect(text('chromatic', byName('C5'))).toContain('odd cycle')
    expect(text('chromatic', byName('K4'))).toContain('all joined to one another')
    // A wheel on an odd rim needs 4 with no K4 in it: only search proves that.
    expect(text('chromatic', byName('W5'))).toMatch(/exhaustive search/)
  })

  it('planar: too many edges, or a real K5 or K3,3, or the right number of faces', () => {
    expect(text('planar', byName('K6'))).toContain('too many edges')
    expect(text('planar', byName('K5'))).toContain('too many edges')
    expect(text('planar', byName('K3,3'))).toContain('exactly K3,3')
    expect(text('planar', petersen())).toContain('K3,3 with extra vertices')
    expect(text('planar', byName('Q3'))).toContain('have 6 regions')
    for (const doc of SAMPLES) {
      const graph = new Graph(doc)
      const s = solve('planar', doc)
      expect(s.answer.startsWith('Yes')).toBe(analyzePlanarity(graph).planar)
      const found = s.steps.at(-1)!.figure?.edges
      if (!found) continue
      // Removing any one of the marked edges must leave the rest planar.
      const part = (ids: string[]) => new Graph({ ...doc, edges: doc.edges.filter((e) => ids.includes(e.id)) })
      expect(analyzePlanarity(part(found)).planar).toBe(false)
      for (const id of found) expect(analyzePlanarity(part(found.filter((x) => x !== id))).planar).toBe(true)
      // K5 has 10 routes between its corners and K3,3 has 9.
      const step = s.steps.at(-2)!
      expect(step.table!.rows).toHaveLength(step.title.includes('K5') ? 10 : 9)
    }
  })

  it('dijkstra: the distances, and routes that add up to them', () => {
    for (const doc of SAMPLES) {
      const graph = new Graph(doc)
      const source = doc.vertices[1]!.id
      const { dist } = weightedShortestPaths(graph, source)
      const routes = solve('dijkstra', doc, source).steps[3]!.table!.rows
      expect(routes).toHaveLength(dist.size - 1)
      const id = (label: string) => doc.vertices.find((v) => v.label === label)!.id
      for (const [to, total, route] of routes) {
        expect(Number(total)).toBe(dist.get(id(to!)))
        const stops = route!.split(' → ').map(id)
        const along = stops.slice(1).reduce((sum, v, i) => sum + graph.weight(graph.findEdge(stops[i]!, v)!), 0)
        expect(along).toBe(Number(total))
      }
    }
    const negative = byName('C4')
    negative.weighted = true
    negative.edges[0]!.weight = -2
    expect(workedSolution('dijkstra', negative).ok).toBe(false)
  })

  it('mst: the least total, and no cycle', () => {
    for (const doc of SAMPLES) {
      const graph = new Graph(doc)
      const best = minimumSpanningForest(graph)
      const s = solve('mst', doc)
      expect(s.answer).toContain(`total weight ${best.totalWeight}.`)
      expect(s.steps.at(-1)!.figure!.edges).toHaveLength(best.edgeIds.length)
    }
  })

  it('eulerian: a walk that uses every edge once, or the reason there is none', () => {
    const bridges = solve('eulerian', byName('K4'))
    expect(bridges.answer).toMatch(/^No/)
    for (const name of ['K5', 'C6', 'P5']) {
      const doc = byName(name)
      const walk = solve('eulerian', doc).steps.find((s) => s.title === 'Build the walk')!
      expect(new Set(walk.figure!.edges).size).toBe(doc.edges.length)
      expect(walk.table!.rows).toHaveLength(doc.edges.length)
    }
    const arrows = { ...byName('C3'), directed: true }
    expect(solve('eulerian', arrows).answer).toMatch(/circuit/)
  })
})
