import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { generate } from '../graph/generators'
import { parseGraphCommand } from '../graph/generators/commands'
import {
  applyEdgeListPlan,
  docFromEdges,
  parseEdgeList,
  planEdgeList,
} from '../graph/model/builder'
import { Graph, emptyDocument } from '../graph/model/graph'
import type { GraphDocument } from '../graph/model/types'
import {
  CHALLENGES,
  CHALLENGE_MAX_ORDER,
  LEVEL_NAMES,
  challengeById,
  checkChallenge,
  graphProblem,
} from './challenges'
import {
  CHALLENGE_PROGRESS_KEY,
  loadSolved,
  markSolved,
  useChallengeProgress,
} from './progress'

/**
 * Builds a solution the way the app would if it were typed into the quick
 * box: a generator command if it reads as one, otherwise an edge list added to
 * an empty graph.
 */
const documentFor = (solution: string): GraphDocument => {
  const command = parseGraphCommand(solution)
  if (command) return generate(command.generatorId, command.params)
  const parsed = parseEdgeList(solution)
  if (!parsed) throw new Error(`"${solution}" is neither a command nor an edge list`)
  const empty = emptyDocument()
  return applyEdgeListPlan(empty, planEdgeList(empty, parsed)).document
}

const graphFor = (solution: string): Graph => new Graph(documentFor(solution))

const graphOf = (edges: string[], options?: { directed?: boolean }): Graph =>
  new Graph(docFromEdges(edges, options))

const challenge = (id: string) => {
  const found = challengeById(id)
  if (!found) throw new Error(`No challenge "${id}"`)
  return found
}

const solves = (id: string, g: Graph): boolean => checkChallenge(challenge(id), g).solved

describe('the challenge list', () => {
  it('has between 14 and 16 challenges with unique ids', () => {
    expect(CHALLENGES.length).toBeGreaterThanOrEqual(14)
    expect(CHALLENGES.length).toBeLessThanOrEqual(16)
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length)
    expect(new Set(CHALLENGES.map((c) => c.title)).size).toBe(CHALLENGES.length)
  })

  it('rises in difficulty and uses every level', () => {
    const levels = CHALLENGES.map((c) => c.level)
    expect(levels).toEqual([...levels].sort((a, b) => a - b))
    expect(new Set(levels)).toEqual(new Set([1, 2, 3]))
    for (const level of levels) expect(LEVEL_NAMES[level]).toBeTruthy()
  })

  it('finds a challenge by id', () => {
    for (const c of CHALLENGES) expect(challengeById(c.id)).toBe(c)
    expect(challengeById('no-such-challenge')).toBeUndefined()
  })

  it('writes its copy in plain sentence case', () => {
    for (const c of CHALLENGES) {
      for (const text of [c.title, c.goal, c.hint, ...c.conditions.map((x) => x.label)]) {
        expect(text.trim()).toBe(text)
        expect(text).not.toMatch(/!/)
        expect(text[0]).toBe(text[0]!.toUpperCase())
      }
      expect(c.goal).toMatch(/^Draw .*\.$/)
      expect(c.hint).toMatch(/\.$/)
      // One sentence: the only full stop is the last character.
      expect(c.hint.indexOf('. ')).toBe(-1)
    }
  })
})

describe.each(CHALLENGES)('challenge "$title"', (c) => {
  it('has two to four labelled conditions', () => {
    expect(c.conditions.length).toBeGreaterThanOrEqual(2)
    expect(c.conditions.length).toBeLessThanOrEqual(4)
    expect(new Set(c.conditions.map((x) => x.label)).size).toBe(c.conditions.length)
  })

  it('is solved by its own solution', () => {
    const g = graphFor(c.solution)
    expect(g.directed).toBe(false)
    expect(g.isSimple()).toBe(true)
    expect(g.order).toBeLessThanOrEqual(CHALLENGE_MAX_ORDER)
    expect(graphProblem(g)).toBeNull()

    const result = checkChallenge(c, g)
    expect(result.met).toEqual(c.conditions.map(() => true))
    expect(result.solved).toBe(true)
  })

  it('is not solved by the empty graph, and nothing is lit', () => {
    const result = checkChallenge(c, new Graph(emptyDocument()))
    expect(result.solved).toBe(false)
    expect(result.met).toEqual(c.conditions.map(() => false))
  })

  it('is not solved by a single vertex or a single edge', () => {
    expect(checkChallenge(c, graphOf(['A'])).solved).toBe(false)
    expect(checkChallenge(c, graphOf(['A-B'])).solved).toBe(false)
  })

  it('meets no condition once the solution is made directed', () => {
    const g = new Graph({ ...documentFor(c.solution), directed: true })
    const result = checkChallenge(c, g)
    expect(result.met).toEqual(c.conditions.map(() => false))
    expect(result.solved).toBe(false)
  })

  it('meets no condition once the solution has a loop or a repeated edge', () => {
    const doc = documentFor(c.solution)
    const first = doc.edges[0]!
    const looped = new Graph({
      ...doc,
      edges: [...doc.edges, { id: 'loop', source: first.source, target: first.source }],
    })
    const doubled = new Graph({
      ...doc,
      edges: [...doc.edges, { id: 'twin', source: first.target, target: first.source }],
    })
    for (const g of [looped, doubled]) {
      expect(checkChallenge(c, g).met).toEqual(c.conditions.map(() => false))
    }
  })

  it('is no longer solved when an edge of the solution is removed', () => {
    // Every challenge here is tight in at least one edge; removing the first
    // edge of the solution always breaks a count, a degree or a property.
    const doc = documentFor(c.solution)
    const g = new Graph({ ...doc, edges: doc.edges.slice(1) })
    expect(checkChallenge(c, g).solved).toBe(false)
  })
})

describe('near misses', () => {
  it('a path is a tree but has only two leaves', () => {
    const result = checkChallenge(challenge('four-leaves'), graphFor('P7'))
    expect(result.met).toEqual([true, true, false])
  })

  it('a 6-cycle is regular of degree 2 but connected', () => {
    const result = checkChallenge(challenge('regular-in-two-pieces'), graphFor('C6'))
    expect(result.met).toEqual([true, true, false])
  })

  it('a wheel has enough edges but is not bipartite', () => {
    const result = checkChallenge(challenge('two-sides'), graphFor('W5'))
    expect(result.met).toEqual([true, true, false])
  })

  it('a triangle with one tail has a single bridge', () => {
    expect(solves('two-bridges', graphOf(['A-B', 'B-C', 'C-A', 'C-D']))).toBe(false)
    expect(solves('two-bridges', graphOf(['A-B', 'B-C', 'C-A', 'C-D', 'A-E']))).toBe(true)
  })

  it('a 5-cycle has an Eulerian circuit and a Hamiltonian cycle', () => {
    const result = checkChallenge(challenge('euler-not-hamilton'), graphFor('C5'))
    expect(result.met).toEqual([true, true, false])
  })

  it('a star is a tree with no perfect matching', () => {
    expect(checkChallenge(challenge('paired-off'), graphFor('S5')).met).toEqual([
      true,
      false,
      false,
    ])
  })

  it('a 5-cycle has a Hamiltonian cycle, and a star has a cut vertex', () => {
    expect(checkChallenge(challenge('path-not-cycle'), graphFor('C5')).met).toEqual([
      true,
      true,
      false,
    ])
    // S4 is a centre and 4 leaves: 5 vertices, connected, and the centre cuts it.
    expect(checkChallenge(challenge('path-not-cycle'), graphFor('S4')).met).toEqual([
      false,
      false,
      true,
    ])
  })

  it('K3,3 has 6 vertices but too few edges and is not planar', () => {
    expect(checkChallenge(challenge('flat-and-full'), graphFor('K3,3')).met).toEqual([
      true,
      false,
      false,
    ])
  })

  it('the triangular prism has triangles and the wrong order, and the Wagner graph is not planar', () => {
    const prism = graphOf(['A-B', 'B-C', 'C-A', 'D-E', 'E-F', 'F-D', 'A-D', 'B-E', 'C-F'])
    expect(solves('cubic-flat-no-triangle', prism)).toBe(false)
    // The Wagner graph: an 8-cycle with its four long diagonals. Cubic and
    // triangle-free, but not planar.
    const wagner = graphOf([
      'A-B', 'B-C', 'C-D', 'D-E', 'E-F', 'F-G', 'G-H', 'H-A',
      'A-E', 'B-F', 'C-G', 'D-H',
    ])
    expect(checkChallenge(challenge('cubic-flat-no-triangle'), wagner).met).toEqual([
      true,
      true,
      true,
      false,
    ])
  })

  it('K5 is not planar but has 10 edges', () => {
    expect(checkChallenge(challenge('fewest-edges-not-planar'), graphFor('K5')).met).toEqual([
      true,
      false,
    ])
  })

  it('two K4s sharing a vertex have edge connectivity 3', () => {
    const g = graphOf([
      'A-B', 'A-C', 'A-D', 'B-C', 'B-D', 'C-D',
      'A-E', 'A-F', 'A-G', 'E-F', 'E-G', 'F-G',
    ])
    expect(checkChallenge(challenge('three-numbers-apart'), g).met).toEqual([true, false, true])
  })

  it('a 10-cycle and K5,5 miss the Petersen conditions', () => {
    const c = challenge('close-without-short-cycles')
    expect(checkChallenge(c, graphFor('C10')).met).toEqual([true, false, false])
    expect(checkChallenge(c, graphFor('K5,5')).met).toEqual([true, true, false])
  })

  it('the Petersen graph and the cube are cubic and connected but have perfect matchings', () => {
    const c = challenge('cubic-no-perfect-matching')
    expect(checkChallenge(c, graphFor('petersen')).met).toEqual([true, true, false])
    expect(checkChallenge(c, graphFor('Q3')).met).toEqual([true, true, false])
  })

  it('a 5-cycle needs only 3 colours, and K4 has a triangle', () => {
    const c = challenge('four-colours-no-triangle')
    expect(checkChallenge(c, graphFor('C5')).met).toEqual([true, true, false])
    expect(checkChallenge(c, graphFor('K4')).met).toEqual([true, false, true])
  })
})

describe('graphProblem', () => {
  it('has nothing to say about a simple undirected graph, or an empty one', () => {
    expect(graphProblem(graphFor('K4'))).toBeNull()
    expect(graphProblem(new Graph(emptyDocument()))).toBeNull()
  })

  it('names what stops a graph being judged', () => {
    expect(graphProblem(graphOf(['A->B'], { directed: true }))).toMatch(/directed/)
    expect(graphProblem(graphOf(['A-A']))).toMatch(/loop/)
    expect(graphProblem(graphOf(['A-B', 'B-A']))).toMatch(/more than once/)
    expect(graphProblem(graphFor(`P${CHALLENGE_MAX_ORDER + 1}`))).toMatch(/more than 20 vertices/)
    expect(graphProblem(graphFor(`P${CHALLENGE_MAX_ORDER}`))).toBeNull()
  })

  it('goes with every condition being unmet on a graph that is too large', () => {
    const big = graphFor(`K${CHALLENGE_MAX_ORDER + 1}`)
    for (const c of CHALLENGES) {
      expect(checkChallenge(c, big).met).toEqual(c.conditions.map(() => false))
    }
  })
})

describe('progress', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useChallengeProgress.setState({ solved: new Set() })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts with nothing solved', () => {
    expect(loadSolved().size).toBe(0)
  })

  it('remembers what was marked, under its own key', () => {
    expect([...markSolved('four-leaves')]).toEqual(['four-leaves'])
    expect([...markSolved('two-sides')]).toEqual(['four-leaves', 'two-sides'])
    expect([...markSolved('four-leaves')]).toEqual(['four-leaves', 'two-sides'])

    expect([...loadSolved()]).toEqual(['four-leaves', 'two-sides'])
    expect(JSON.parse(window.localStorage.getItem(CHALLENGE_PROGRESS_KEY)!)).toEqual([
      'four-leaves',
      'two-sides',
    ])
    expect(CHALLENGE_PROGRESS_KEY).toBe('graphualize.challenges.v1')
  })

  it('reads anything unreadable as nothing solved', () => {
    window.localStorage.setItem(CHALLENGE_PROGRESS_KEY, '{not json')
    expect(loadSolved().size).toBe(0)
    window.localStorage.setItem(CHALLENGE_PROGRESS_KEY, '{"a":1}')
    expect(loadSolved().size).toBe(0)
    window.localStorage.setItem(CHALLENGE_PROGRESS_KEY, '["a", 2, null, "b"]')
    expect([...loadSolved()]).toEqual(['a', 'b'])
  })

  it('does not throw when storage does', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(loadSolved().size).toBe(0)
    expect([...markSolved('four-leaves')]).toEqual(['four-leaves'])
  })

  it('keeps the store in step, and keeps progress for the session without storage', () => {
    const { mark } = useChallengeProgress.getState()
    mark('four-leaves')
    expect([...useChallengeProgress.getState().solved]).toEqual(['four-leaves'])
    expect([...loadSolved()]).toEqual(['four-leaves'])

    // Marking again changes nothing, not even the set's identity.
    const before = useChallengeProgress.getState().solved
    mark('four-leaves')
    expect(useChallengeProgress.getState().solved).toBe(before)

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    mark('two-sides')
    expect([...useChallengeProgress.getState().solved].sort()).toEqual([
      'four-leaves',
      'two-sides',
    ])
  })
})
