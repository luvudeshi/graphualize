/**
 * Challenges: small drawing puzzles, checked by the same analysis code the
 * inspector reads from.
 *
 * A challenge is a goal sentence and two to four conditions. Each condition
 * is a predicate on the live graph, so its lamp can light the moment it holds;
 * the challenge is solved when every condition holds at once. Any graph that
 * meets the conditions counts — the `solution` is one answer, not the answer.
 *
 * Every challenge is about a simple undirected graph. That is part of every
 * check rather than a condition on show: while the graph is directed, has a
 * loop or a repeated edge, is empty, or is larger than {@link CHALLENGE_MAX_ORDER},
 * no condition is met, and {@link graphProblem} says why in a sentence.
 *
 * This module is pure: no React, no store.
 */

import type { Graph } from '../graph/model/graph'
import { chromaticNumber } from '../graph/properties/coloring'
import {
  biconnectivity,
  edgeConnectivity,
  vertexConnectivity,
} from '../graph/properties/connectivity'
import { analyzeEulerian, girth } from '../graph/properties/cycles'
import { analyzeDistances } from '../graph/properties/distance'
import { hamiltonian } from '../graph/properties/hamiltonian'
import { maximumMatching } from '../graph/properties/matching'
import { analyzePlanarity } from '../graph/properties/planarity'
import { analyzeBipartite, analyzeRegularity, analyzeTree } from '../graph/properties/structure'
import { connectedComponents } from '../graph/properties/traversal'

export interface Condition {
  label: string
  met: (g: Graph) => boolean
}

export interface Challenge {
  id: string
  title: string
  goal: string
  hint: string
  level: 1 | 2 | 3
  conditions: Condition[]
  /** A typed command or edge list that solves it, e.g. 'K3,3'. */
  solution: string
}

/**
 * No challenge needs more vertices than this (the largest answer has 16), and
 * every check stays well under a millisecond or two below it, so the lamps can
 * be re-read on every edit.
 */
export const CHALLENGE_MAX_ORDER = 20

/**
 * The tour search is a dynamic program over all subsets of the vertices, the
 * one check here that doubles with each extra vertex. Both challenges that use
 * it fix the number of vertices at 5; this is the guard behind that.
 */
const TOUR_MAX_ORDER = 12

/** What a level is called wherever challenges are listed. */
export const LEVEL_NAMES: Record<Challenge['level'], string> = {
  1: 'Warm-up',
  2: 'Course',
  3: 'Hard',
}

/**
 * Why no condition can be met on this graph as it stands, or null when the
 * graph is one the challenges can judge. The empty graph is not a problem to
 * report — there is simply nothing to check yet.
 */
export const graphProblem = (g: Graph): string | null => {
  if (g.directed) {
    return 'This graph is directed. Challenges are checked on undirected graphs.'
  }
  if (g.selfLoops().length > 0) {
    return 'This graph has a loop. Challenges are checked on simple graphs.'
  }
  if (g.parallelEdgeGroups().length > 0) {
    return 'Two vertices are joined more than once. Challenges are checked on simple graphs.'
  }
  if (g.order > CHALLENGE_MAX_ORDER) {
    return `This graph has more than ${CHALLENGE_MAX_ORDER} vertices, which is more than any challenge needs.`
  }
  return null
}

const judgeable = (g: Graph): boolean => g.order > 0 && graphProblem(g) === null

/** A condition that only ever holds for a graph the challenges can judge. */
const when = (label: string, holds: (g: Graph) => boolean): Condition => ({
  label,
  met: (g) => judgeable(g) && holds(g),
})

/* ------------------------------------------------------------------ */
/* The vocabulary the conditions are written in                        */
/* ------------------------------------------------------------------ */

const connected = (g: Graph): boolean => connectedComponents(g).length === 1

const leaves = (g: Graph): number => g.vertexIds.filter((id) => g.degree(id) === 1).length

const everyDegreeIs = (g: Graph, d: number): boolean => analyzeRegularity(g).degree === d

/** On a simple graph a shortest cycle of length 3 is exactly a triangle. */
const triangleFree = (g: Graph): boolean => girth(g).value !== 3

const hasCycle = (g: Graph): boolean => !analyzeTree(g).isForest

const hasPerfectMatching = (g: Graph): boolean => {
  const matching = maximumMatching(g).value
  return matching.isMaximum && matching.isPerfect
}

/** True only when the search ran to the end and found no perfect matching. */
const hasNoPerfectMatching = (g: Graph): boolean => {
  const matching = maximumMatching(g).value
  return matching.isMaximum && !matching.isPerfect
}

/** Null when the graph is too large for the tour search to be worth running. */
const tours = (g: Graph) => {
  if (g.order > TOUR_MAX_ORDER) return null
  const result = hamiltonian(g).value
  return result.searched ? result : null
}

/* ------------------------------------------------------------------ */
/* The challenges                                                      */
/* ------------------------------------------------------------------ */

export const CHALLENGES: Challenge[] = [
  /* Warm-up */
  {
    id: 'four-leaves',
    title: 'Four leaves',
    goal: 'Draw a tree with 7 vertices and exactly 4 leaves.',
    hint: 'A path has only 2 leaves, and each extra branch off it adds one more.',
    level: 1,
    conditions: [
      when('Has 7 vertices', (g) => g.order === 7),
      when('Is a tree: connected, with no cycle', (g) => analyzeTree(g).isTree),
      when('Exactly 4 vertices have degree 1', (g) => leaves(g) === 4),
    ],
    solution: 'a-b-c-d-e, b-f, d-g',
  },
  {
    id: 'regular-in-two-pieces',
    title: 'Regular, in two pieces',
    goal: 'Draw a graph with 6 vertices in which every vertex has degree 2, but which is not connected.',
    hint: 'A connected graph in which every degree is 2 is a single cycle, so use more than one cycle.',
    level: 1,
    conditions: [
      when('Has 6 vertices', (g) => g.order === 6),
      when('Every vertex has degree 2', (g) => everyDegreeIs(g, 2)),
      when('Is not connected', (g) => !connected(g)),
    ],
    solution: 'a-b-c-a, d-e-f-d',
  },
  {
    id: 'two-sides',
    title: 'Two sides',
    goal: 'Draw a bipartite graph with 6 vertices and at least 7 edges.',
    hint: 'Split the vertices into two groups first, then only ever join one group to the other.',
    level: 1,
    conditions: [
      when('Has 6 vertices', (g) => g.order === 6),
      when('Has at least 7 edges', (g) => g.size >= 7),
      when('Is bipartite', (g) => analyzeBipartite(g).isBipartite),
    ],
    solution: 'a-b-c-d-e-f-a, a-d',
  },
  {
    id: 'one-stroke',
    title: 'One stroke, two ends',
    goal: 'Draw a graph with 5 vertices and 6 edges that has an Eulerian trail but no Eulerian circuit.',
    hint: 'A trail that uses every edge once must start and end at the only two vertices of odd degree.',
    level: 1,
    conditions: [
      when('Has 5 vertices and 6 edges', (g) => g.order === 5 && g.size === 6),
      when('Has an Eulerian trail', (g) => analyzeEulerian(g).hasTrail),
      when('Has no Eulerian circuit', (g) => g.size > 0 && !analyzeEulerian(g).hasCircuit),
    ],
    solution: 'a-b-c-d-a, a-e-b',
  },
  {
    id: 'two-bridges',
    title: 'Two bridges and a cycle',
    goal: 'Draw a connected graph that contains a cycle and has exactly 2 bridges.',
    hint: 'An edge on a cycle is never a bridge, so the bridges have to hang off the cycle.',
    level: 1,
    conditions: [
      when('Is connected', connected),
      when('Contains a cycle', hasCycle),
      when('Has exactly 2 bridges', (g) => biconnectivity(g).bridges.length === 2),
    ],
    solution: 'a-b-c-a, c-d-e',
  },

  /* Course */
  {
    id: 'euler-not-hamilton',
    title: 'Every edge, not every vertex',
    goal: 'Draw a connected graph with 5 vertices that has an Eulerian circuit but no Hamiltonian cycle.',
    hint: 'Every degree must be even, and a vertex that two cycles share has to be passed twice.',
    level: 2,
    conditions: [
      when('Is connected, with 5 vertices', (g) => g.order === 5 && connected(g)),
      when('Has an Eulerian circuit', (g) => g.size > 0 && analyzeEulerian(g).hasCircuit),
      when('Has no Hamiltonian cycle', (g) => {
        const result = tours(g)
        return result !== null && result.cycle === null
      }),
    ],
    solution: 'a-b-c-a, c-d-e-c',
  },
  {
    id: 'paired-off',
    title: 'Paired off',
    goal: 'Draw a tree with 6 vertices and exactly 3 leaves that has a perfect matching.',
    hint: 'A leaf can only be matched to its one neighbour, so no two leaves may share a neighbour.',
    level: 2,
    conditions: [
      when('Is a tree with 6 vertices', (g) => g.order === 6 && analyzeTree(g).isTree),
      when('Exactly 3 vertices have degree 1', (g) => leaves(g) === 3),
      when('Has a perfect matching', hasPerfectMatching),
    ],
    solution: 'a-b-c, a-d, b-e, c-f',
  },
  {
    id: 'no-bridges-two-cuts',
    title: 'Cut vertices without bridges',
    goal: 'Draw a connected graph with 7 vertices that has exactly 2 cut vertices and no bridges.',
    hint: 'Two cycles that share a single vertex make it a cut vertex without making any edge a bridge.',
    level: 2,
    conditions: [
      when('Is connected, with 7 vertices', (g) => g.order === 7 && connected(g)),
      when('Has exactly 2 cut vertices', (g) => biconnectivity(g).articulationPoints.length === 2),
      when('Has no bridges', (g) => g.size > 0 && biconnectivity(g).bridges.length === 0),
    ],
    solution: 'a-b-c-a, c-d-e-c, e-f-g-e',
  },
  {
    id: 'path-not-cycle',
    title: 'A way through, no way round',
    goal: 'Draw a connected graph with 5 vertices and no cut vertex that has a Hamiltonian path but no Hamiltonian cycle.',
    hint: 'In a bipartite graph a Hamiltonian cycle needs both sides to be the same size.',
    level: 2,
    conditions: [
      when(
        'Is connected, with 5 vertices and no cut vertex',
        (g) => g.order === 5 && connected(g) && biconnectivity(g).articulationPoints.length === 0,
      ),
      when('Has a Hamiltonian path', (g) => {
        const result = tours(g)
        return result !== null && result.path !== null
      }),
      when('Has no Hamiltonian cycle', (g) => {
        const result = tours(g)
        return result !== null && result.cycle === null
      }),
    ],
    solution: 'K2,3',
  },
  {
    id: 'flat-and-full',
    title: 'Flat and full',
    goal: 'Draw a planar graph with 6 vertices and 12 edges.',
    hint: 'A planar graph with n vertices has at most 3n − 6 edges, and reaches that only when every face is a triangle.',
    level: 2,
    conditions: [
      when('Has 6 vertices', (g) => g.order === 6),
      when('Has 12 edges', (g) => g.size === 12),
      when('Is planar', (g) => analyzePlanarity(g).planar === true),
    ],
    solution: 'a-b-c-d-a, e-a, e-b, e-c, e-d, f-a, f-b, f-c, f-d',
  },
  {
    id: 'cubic-flat-no-triangle',
    title: 'Three each, no triangle',
    goal: 'Draw a planar graph with 8 vertices in which every vertex has degree 3 and there is no triangle.',
    hint: 'The corners and edges of a familiar solid do this, and it can be flattened onto the page.',
    level: 2,
    conditions: [
      when('Has 8 vertices', (g) => g.order === 8),
      when('Every vertex has degree 3', (g) => everyDegreeIs(g, 3)),
      when('Has no triangle', (g) => g.size > 0 && triangleFree(g)),
      when('Is planar', (g) => analyzePlanarity(g).planar === true),
    ],
    solution: 'Q3',
  },

  /* Hard */
  {
    id: 'fewest-edges-not-planar',
    title: 'Not flat, on nine edges',
    goal: 'Draw a graph that is not planar and has at most 9 edges.',
    hint: 'The complete graph on 5 vertices is not planar but has 10 edges, so look to the other classic non-planar graph.',
    level: 3,
    conditions: [
      when('Is not planar', (g) => analyzePlanarity(g).planar === false),
      when('Has at most 9 edges', (g) => g.size > 0 && g.size <= 9),
    ],
    solution: 'K3,3',
  },
  {
    id: 'three-numbers-apart',
    title: 'Three numbers apart',
    goal: 'Draw a graph with minimum degree 3, edge connectivity 2 and vertex connectivity 1.',
    hint: 'Two dense clusters joined only through one vertex keep every degree high while that vertex stays a cut vertex.',
    level: 3,
    conditions: [
      when('The smallest degree is 3', (g) => analyzeRegularity(g).min === 3),
      when(
        'Removing 2 edges can disconnect it, and removing 1 cannot',
        (g) => edgeConnectivity(g)?.value === 2,
      ),
      when('Removing 1 vertex can disconnect it', (g) => vertexConnectivity(g)?.value === 1),
    ],
    solution: 'a-b-c-d-a, a-c, b-d, e-f-g-h-e, e-g, f-h, a-e, a-f',
  },
  {
    id: 'close-without-short-cycles',
    title: 'Close, with no short cycle',
    goal: 'Draw a graph with 10 vertices that has diameter 2 and whose shortest cycle has length 5.',
    hint: 'With no triangle and no 4-cycle, a vertex of degree 3 has 3 neighbours and 6 more vertices at distance 2, which makes 10 in all.',
    level: 3,
    conditions: [
      when('Has 10 vertices', (g) => g.order === 10),
      when(
        'Has diameter 2',
        (g) => analyzeDistances(g, { useWeights: false }).diameter === 2,
      ),
      when('The shortest cycle has length 5', (g) => girth(g).value === 5),
    ],
    solution: 'petersen',
  },
  {
    id: 'cubic-no-perfect-matching',
    title: 'Three each, no perfect matching',
    goal: 'Draw a connected graph in which every vertex has degree 3 and which has no perfect matching.',
    hint: 'Without a bridge such a graph always has a perfect matching, so look for a vertex whose removal leaves too many odd pieces.',
    level: 3,
    conditions: [
      when('Is connected', connected),
      when('Every vertex has degree 3', (g) => everyDegreeIs(g, 3)),
      when('Has no perfect matching', hasNoPerfectMatching),
    ],
    solution:
      'o-a, a-a1, a-a2, a1-a3, a1-a4, a2-a3, a2-a4, a3-a4, ' +
      'o-b, b-b1, b-b2, b1-b3, b1-b4, b2-b3, b2-b4, b3-b4, ' +
      'o-c, c-c1, c-c2, c1-c3, c1-c4, c2-c3, c2-c4, c3-c4',
  },
  {
    id: 'four-colours-no-triangle',
    title: 'Four colours, no triangle',
    goal: 'Draw a graph with at most 11 vertices that has no triangle and cannot be properly coloured with 3 colours.',
    hint: 'A 5-cycle already needs 3 colours; add vertices that copy the neighbourhoods of its vertices so that one last vertex is forced onto a fourth colour.',
    level: 3,
    conditions: [
      when('Has at most 11 vertices', (g) => g.order <= 11),
      when('Has no triangle', (g) => g.size > 0 && triangleFree(g)),
      when('Needs at least 4 colours', (g) => {
        const chromatic = chromaticNumber(g).value
        return chromatic.exact && chromatic.lower >= 4
      }),
    ],
    solution:
      'v1-v2-v3-v4-v5-v1, ' +
      'u1-v2, u1-v5, u2-v1, u2-v3, u3-v2, u3-v4, u4-v3, u4-v5, u5-v4, u5-v1, ' +
      'w-u1, w-u2, w-u3, w-u4, w-u5',
  },
]

const BY_ID = new Map(CHALLENGES.map((c) => [c.id, c] as const))

export const challengeById = (id: string): Challenge | undefined => BY_ID.get(id)

/** Which conditions hold on this graph, in order, and whether they all do. */
export const checkChallenge = (c: Challenge, g: Graph): { met: boolean[]; solved: boolean } => {
  const met = c.conditions.map((condition) => condition.met(g))
  return { met, solved: met.length > 0 && met.every(Boolean) }
}
