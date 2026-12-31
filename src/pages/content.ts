import type { SolverKind } from './solve'
import type { PageSlug } from './site'

export interface PageSection {
  heading: string
  paragraphs: string[]
  list?: string[]
}

export interface PageContent {
  slug: PageSlug
  /** The browser tab and the search result's headline. */
  title: string
  /** The search result's summary. */
  description: string
  heading: string
  lede: string
  kind: SolverKind
  /** What the page shows on arrival. */
  start: string
  /** Inputs one press away; the calculators have these, the graph pages do not. */
  tries?: { label: string; input: string }[]
  /** What the graph pages open in the workbench. */
  command?: string
  sections: PageSection[]
  related: PageSlug[]
}

const TYPING =
  'Type edges as A-B, B-C, C-A. A chain such as A-B-C-D adds three edges at once. Named graphs work too: K5 is complete, C8 is a cycle, P6 a path, W7 a wheel, Q3 a cube and K3,4 complete bipartite.'

export const PAGES: PageContent[] = [
  {
    slug: 'chromatic-number-calculator',
    title: 'Chromatic number calculator with colouring | Graphualize',
    description:
      'Find the chromatic number of any graph and see a colouring that uses it. Type an edge list or a name such as K5 or Petersen. Free, with the reason shown.',
    heading: 'Chromatic number calculator',
    lede: 'Type a graph to get the fewest colours that keep neighbours different, along with a colouring that does it and the reason fewer will not.',
    kind: 'chromatic',
    start: 'Petersen',
    tries: [
      { label: 'Petersen', input: 'Petersen' },
      { label: 'Odd cycle', input: 'C7' },
      { label: 'Wheel', input: 'W6' },
      { label: 'K5', input: 'K5' },
      { label: 'Cube', input: 'Q3' },
    ],
    sections: [
      { heading: 'How to enter a graph', paragraphs: [TYPING] },
      {
        heading: 'What the chromatic number is',
        paragraphs: [
          'A proper colouring gives every vertex a colour so that no edge joins two vertices of the same colour. The chromatic number, written χ(G), is the smallest number of colours that makes this possible.',
          'It answers scheduling questions. Make each exam a vertex and join two exams when a student takes both: the chromatic number is the fewest time slots that avoid every clash.',
        ],
      },
      {
        heading: 'How the answer is proved',
        paragraphs: [
          'A colouring with k colours shows that k is enough. To show that fewer will not do, you need an obstruction: a triangle needs three colours, a clique on k vertices needs k, and any odd cycle needs three.',
          'When those bounds do not meet, the calculator searches every possibility. That is exact up to 24 vertices. Above that, finding the chromatic number can take far too long, since the problem is NP-hard, so you may get a range such as 4 to 5 instead of a guess.',
        ],
      },
      {
        heading: 'Chromatic numbers worth knowing',
        paragraphs: [],
        list: [
          'Any bipartite graph with an edge: 2',
          'A cycle: 2 if its length is even, 3 if it is odd',
          'The complete graph on n vertices: n',
          'A tree with at least one edge: 2',
          'Any planar graph: at most 4, by the four colour theorem',
        ],
      },
    ],
    related: ['bipartite-graph-checker', 'petersen-graph', 'planar-graph-checker'],
  },
  {
    slug: 'bipartite-graph-checker',
    title: 'Bipartite graph checker: test any graph | Graphualize',
    description:
      'Check whether a graph is bipartite. See the two sides coloured, or the odd cycle that proves it is not. Type an edge list and get the answer as you type.',
    heading: 'Bipartite graph checker',
    lede: 'Type a graph to see it split into two sides. If it cannot be split, the odd cycle that prevents it is highlighted.',
    kind: 'bipartite',
    start: 'A-X, A-Y, B-X, B-Z, C-Y, C-Z, D-Z',
    tries: [
      { label: 'Two sides', input: 'A-X, A-Y, B-X, B-Z, C-Y, C-Z, D-Z' },
      { label: 'Even cycle', input: 'C8' },
      { label: 'Odd cycle', input: 'C7' },
      { label: 'Cube', input: 'Q3' },
      { label: 'Petersen', input: 'Petersen' },
    ],
    sections: [
      { heading: 'How to enter a graph', paragraphs: [TYPING] },
      {
        heading: 'What makes a graph bipartite',
        paragraphs: [
          'A graph is bipartite when its vertices split into two sets and every edge goes from one set to the other. Students and the courses they take form one: edges only ever join a student to a course.',
          'A graph is bipartite exactly when it has no cycle of odd length. That is also the same as being colourable with two colours.',
        ],
      },
      {
        heading: 'How to check by hand',
        paragraphs: [
          'Put any vertex on the left. Put its neighbours on the right, their neighbours on the left, and carry on. If you ever have to put a vertex on both sides, the graph is not bipartite, and the two routes that led you there close up into an odd cycle. If the graph is in several pieces, do this once for each.',
          'This is a breadth-first search, so it takes time proportional to the number of vertices and edges.',
        ],
      },
      {
        heading: 'Common examples',
        paragraphs: [],
        list: [
          'Every tree is bipartite, because it has no cycles at all',
          'Every hypercube and every grid is bipartite',
          'Even cycles are bipartite and odd cycles are not',
          'Any graph containing a triangle is not bipartite',
        ],
      },
    ],
    related: ['chromatic-number-calculator', 'utility-graph-k33', 'planar-graph-checker'],
  },
  {
    slug: 'planar-graph-checker',
    title: 'Planar graph checker: is a graph planar? | Graphualize',
    description:
      'Check whether a graph is planar and see why. Type an edge list or a name such as K3,3 for a yes or no with the reason, tested exactly up to 40 vertices.',
    heading: 'Planar graph checker',
    lede: 'Type a graph to find out whether it can be drawn on paper with no two edges crossing, and the reason either way.',
    kind: 'planar',
    start: 'K3,3',
    tries: [
      { label: 'K3,3', input: 'K3,3' },
      { label: 'K5', input: 'K5' },
      { label: 'K4', input: 'K4' },
      { label: 'Cube', input: 'Q3' },
      { label: 'Petersen', input: 'Petersen' },
    ],
    sections: [
      { heading: 'How to enter a graph', paragraphs: [TYPING] },
      {
        heading: 'What planar means',
        paragraphs: [
          'A graph is planar if some drawing of it in the plane has no crossing edges. The drawing you happen to have does not settle it: K4 is often drawn as a square with crossing diagonals, but moving one corner inside the triangle made by the others removes the crossing.',
          'The display above lets springs arrange the vertices. It does not look for a crossing-free drawing, so a planar graph can still appear with crossings there.',
        ],
      },
      {
        heading: 'Quick tests',
        paragraphs: [
          'Euler’s formula says that a connected plane drawing with n vertices, m edges and f faces has n − m + f = 2. Two limits follow from it, both for simple graphs with at least three vertices.',
        ],
        list: [
          'A planar graph has at most 3n − 6 edges. K5 has 10 edges and the limit is 9, so it is not planar.',
          'A planar graph with no triangles has at most 2n − 4 edges. K3,3 has 9 and the limit is 8, so it is not planar.',
        ],
      },
      {
        heading: 'When counting edges is not enough',
        paragraphs: [
          'Passing those tests does not prove a graph is planar. The Petersen graph has 10 vertices and 15 edges, well under the limit of 24, and still is not planar.',
          'Kuratowski’s theorem gives the full answer: a graph is planar exactly when it contains no subdivision of K5 or K3,3. This checker decides it by building a drawing one path at a time, and reports “not planar” when a path has no face left to go in.',
        ],
      },
    ],
    related: ['utility-graph-k33', 'complete-graph-k5', 'petersen-graph'],
  },
  {
    slug: 'eulerian-path-calculator',
    title: 'Eulerian path and circuit calculator | Graphualize',
    description:
      'Find an Eulerian path or circuit in a graph, or see which odd degree vertices rule it out. Type an edge list and get the full walk, edge by edge.',
    heading: 'Eulerian path calculator',
    lede: 'Type a graph to get a walk that uses every edge exactly once, or the reason there is none.',
    kind: 'eulerian',
    start: 'A-B, B-C, C-D, D-A, A-C, B-E, C-E',
    tries: [
      { label: 'Path', input: 'A-B, B-C, C-D, D-A, A-C' },
      { label: 'Circuit', input: 'A-B, B-C, C-A, C-D, D-E, E-C' },
      { label: 'K5', input: 'K5' },
      { label: 'K4', input: 'K4' },
      { label: 'Seven bridges', input: 'example:konigsberg' },
    ],
    sections: [
      { heading: 'How to enter a graph', paragraphs: [TYPING, 'Repeat an edge to add a parallel one: A-B, A-B puts two edges between A and B.'] },
      {
        heading: 'Path or circuit',
        paragraphs: [
          'An Eulerian path uses every edge of the graph exactly once. An Eulerian circuit does the same and ends where it began. Drawing a figure without lifting your pen or retracing a line is the same problem.',
        ],
      },
      {
        heading: 'The rule',
        paragraphs: [
          'Count the vertices with an odd number of edges. All the edges also have to be in one connected piece.',
        ],
        list: [
          'No odd vertices: there is an Eulerian circuit, starting anywhere that has an edge',
          'Exactly two odd vertices: there is an Eulerian path, and it must start at one and end at the other',
          'More than two: there is neither',
        ],
      },
      {
        heading: 'Why it works',
        paragraphs: [
          'Each time a walk passes through a vertex it uses two edges, one in and one out. So every vertex in the middle of the walk needs an even number of edges. Only the start and the end can be odd.',
          'When the rule is met, Hierholzer’s algorithm finds the walk: follow unused edges until stuck, then splice in detours from vertices that still have edges left.',
        ],
      },
    ],
    related: ['seven-bridges-of-konigsberg', 'hamiltonian-cycle-finder', 'complete-graph-k5'],
  },
  {
    slug: 'hamiltonian-cycle-finder',
    title: 'Hamiltonian cycle and path finder | Graphualize',
    description:
      'Find a Hamiltonian cycle or path in a graph, or a proof that there is none. Type an edge list or a graph name. Exact for graphs of up to 20 vertices.',
    heading: 'Hamiltonian cycle finder',
    lede: 'Type a graph to look for a tour that visits every vertex exactly once and returns to where it started.',
    kind: 'hamiltonian',
    start: 'Q3',
    tries: [
      { label: 'Cube', input: 'Q3' },
      { label: 'Petersen', input: 'Petersen' },
      { label: 'K3,3', input: 'K3,3' },
      { label: 'K3,4', input: 'K3,4' },
      { label: 'Grid', input: 'grid(3,4)' },
    ],
    sections: [
      { heading: 'How to enter a graph', paragraphs: [TYPING] },
      {
        heading: 'Hamiltonian and Eulerian',
        paragraphs: [
          'A Hamiltonian cycle visits every vertex once. An Eulerian circuit uses every edge once. They sound alike but behave very differently: counting odd degrees settles the Eulerian question, while no comparably simple test is known for the Hamiltonian one.',
        ],
      },
      {
        heading: 'How the search works',
        paragraphs: [
          'First come the quick proofs that there is no cycle: the graph is in pieces, or a vertex has only one neighbour. If none applies, the finder tries every possibility using the Held–Karp method, which remembers which sets of vertices a path has covered rather than each order it covered them in.',
          'The work doubles with every vertex added, so the full search stops at 20 vertices. Up to there, “no cycle” is a proof and not just a failed attempt.',
        ],
      },
      {
        heading: 'Useful facts',
        paragraphs: [],
        list: [
          'If a graph has n vertices, n is at least 3 and every vertex has at least n/2 neighbours, it has a Hamiltonian cycle (Dirac’s theorem)',
          'A bipartite graph with sides of different sizes has no Hamiltonian cycle, which is why K3,4 has none',
          'The Petersen graph has a Hamiltonian path but no Hamiltonian cycle',
        ],
      },
    ],
    related: ['eulerian-path-calculator', 'petersen-graph', 'dijkstra-shortest-path-calculator'],
  },
  {
    slug: 'dijkstra-shortest-path-calculator',
    title: 'Dijkstra shortest path calculator | Graphualize',
    description:
      'Run Dijkstra’s algorithm on your own weighted graph. Type edges with weights such as A-B:4 to get every shortest path and its length from any vertex.',
    heading: 'Dijkstra shortest path calculator',
    lede: 'Type a weighted graph and choose where to start. You get the shortest route to every other vertex, with its total length.',
    kind: 'dijkstra',
    start: 'A-B:4, A-C:1, C-B:2, B-D:5, C-D:8, D-E:3',
    tries: [
      { label: 'Roads', input: 'A-B:4, A-C:1, C-B:2, B-D:5, C-D:8, D-E:3' },
      { label: 'One-way', input: 'A->B:2, B->C:2, A->C:5, C->D:1, D->B:1' },
      { label: 'Random K6', input: 'K6 w2-20' },
      { label: 'No weights', input: 'grid(3,3)' },
    ],
    sections: [
      {
        heading: 'How to enter a weighted graph',
        paragraphs: [
          'Put the weight after a colon: A-B:4 is an edge of length 4. Leave it out and the edge counts as 1. Use an arrow for a one-way edge: A->B:2. If any edge has an arrow, every edge is read as one-way, in the order you typed it.',
        ],
      },
      {
        heading: 'How Dijkstra’s algorithm works',
        paragraphs: ['Every vertex has a tentative distance: 0 for the start and infinity for the rest.'],
        list: [
          'Take the unsettled vertex with the smallest tentative distance, and settle it',
          'For each of its neighbours, see whether going through it is shorter than the best route so far, and update the distance if so',
          'Repeat until every reachable vertex is settled',
        ],
      },
      {
        heading: 'See each step',
        paragraphs: [
          'This page gives the finished answer. The workbench plays the algorithm one move at a time, forwards or backwards, with the priority queue and the distances shown as they change. Open your graph there and choose Dijkstra from the Algorithms menu.',
        ],
      },
      {
        heading: 'When not to use it',
        paragraphs: [
          'Dijkstra needs every weight to be zero or more. Once a vertex is settled the algorithm never returns to it, and a negative edge could have made a shorter route later. Use Bellman–Ford for negative weights. If every edge has the same weight, breadth-first search gives the same answer with less work.',
        ],
      },
    ],
    related: ['adjacency-matrix-to-graph', 'hamiltonian-cycle-finder', 'eulerian-path-calculator'],
  },
  {
    slug: 'adjacency-matrix-to-graph',
    title: 'Adjacency matrix to graph converter | Graphualize',
    description:
      'Turn an adjacency matrix into a drawing of its graph. Paste rows of numbers, directed or undirected, weighted or not, then open the graph to edit it.',
    heading: 'Adjacency matrix to graph',
    lede: 'Paste a matrix and see the graph it describes. Open it in the workbench to edit it or save it as an image.',
    kind: 'matrix',
    start: '0 1 0 0 1\n1 0 1 0 1\n0 1 0 1 0\n0 0 1 0 1\n1 1 0 1 0',
    tries: [
      { label: 'Undirected', input: '0 1 0 0 1\n1 0 1 0 1\n0 1 0 1 0\n0 0 1 0 1\n1 1 0 1 0' },
      { label: 'Directed', input: '0 1 1 0\n0 0 1 0\n0 0 0 1\n1 0 0 0' },
      { label: 'Weighted', input: '0 4 1 0\n4 0 2 5\n1 2 0 8\n0 5 8 0' },
    ],
    sections: [
      {
        heading: 'What to paste',
        paragraphs: [
          'Put one row on each line, with spaces or commas between the numbers. The matrix must be square. You can include row and column names; without them the vertices are called A, B, C and so on.',
        ],
      },
      {
        heading: 'How to read an adjacency matrix',
        paragraphs: [
          'Row i, column j says whether there is an edge from vertex i to vertex j. Zero means there is none. A number other than 0 or 1 is taken as the weight of the edge.',
          'If the matrix is symmetric across its diagonal, the graph is undirected and each edge appears twice. If it is not, the graph is directed. A non-zero entry on the diagonal is a loop, joining a vertex to itself.',
        ],
      },
      {
        heading: 'What the matrix tells you',
        paragraphs: [],
        list: [
          'In an undirected graph with no weights or loops, each row adds up to that vertex’s degree',
          'The kth power of the matrix counts the walks of length k between each pair of vertices, for a graph without weights',
          'The eigenvalues form the graph’s spectrum, and are symmetric about zero when the graph is bipartite',
        ],
      },
      {
        heading: 'Going the other way',
        paragraphs: [
          'Draw a graph in the workbench and its adjacency, degree, Laplacian, incidence and distance matrices are shown beside it. You can copy any of them as LaTeX.',
        ],
      },
    ],
    related: ['dijkstra-shortest-path-calculator', 'bipartite-graph-checker', 'chromatic-number-calculator'],
  },
  {
    slug: 'petersen-graph',
    title: 'Petersen graph: properties and interactive drawing | Graphualize',
    description:
      'The Petersen graph has 10 vertices, 15 edges, chromatic number 3 and girth 5. It is not planar and has no Hamiltonian cycle. See why, and drag it around.',
    heading: 'Petersen graph',
    lede: 'Ten vertices, fifteen edges, and three edges at every vertex. It is small enough to draw by hand, and it disproves a surprising number of reasonable guesses.',
    kind: 'properties',
    start: 'Petersen',
    command: 'example:petersen',
    sections: [
      {
        heading: 'How it is built',
        paragraphs: [
          'The usual drawing is a pentagon around a five-pointed star, with each corner of the pentagon joined to a point of the star.',
          'There is a neater description. Take the ten ways to choose two things from five, make each pair a vertex, and join two pairs when they have nothing in common. That makes it the Kneser graph K(5,2), and explains its symmetry: any shuffle of the five things is a symmetry of the graph, which gives all 120 of them.',
        ],
      },
      {
        heading: 'Why it has no Hamiltonian cycle',
        paragraphs: [
          'It has a path through all ten vertices, but that path never closes into a cycle. Remove any one vertex, though, and the remaining nine do have a Hamiltonian cycle. Graphs like this are called hypohamiltonian, and the Petersen graph is the smallest.',
        ],
      },
      {
        heading: 'Why it is not planar',
        paragraphs: [
          'Counting edges by the usual rule does not show it: 15 is below the limit of 3 × 10 − 6 = 24. But the shortest cycle has length 5, so every face of a flat drawing would need at least five edges, and that lowers the limit to 5(n − 2)/3, which is just over 13. It has 15.',
          'You can also shrink the five edges between the pentagon and the star to points, which leaves K5.',
        ],
      },
      {
        heading: 'Other properties',
        paragraphs: [],
        list: [
          'Chromatic number 3: it has odd cycles, so two colours are not enough',
          'Its edges need four colours, one more than its degree, which makes it a snark',
          'Any two vertices that are not joined have exactly one neighbour in common, so its diameter is 2',
          'It is the smallest graph with three edges at every vertex and no cycle shorter than 5',
          'It has a perfect matching: the five edges joining the pentagon to the star',
        ],
      },
    ],
    related: ['hamiltonian-cycle-finder', 'chromatic-number-calculator', 'planar-graph-checker'],
  },
  {
    slug: 'complete-graph-k5',
    title: 'Complete graph K5: properties and drawing | Graphualize',
    description:
      'K5 is the complete graph on 5 vertices, with 10 edges and chromatic number 5. See why it is not planar and why it has an Eulerian circuit, and drag it around.',
    heading: 'Complete graph K5',
    lede: 'Five vertices with every pair joined, drawn as a pentagon with a star inside. It is the smallest graph that cannot be drawn without a crossing.',
    kind: 'properties',
    start: 'K5',
    command: 'example:k5',
    sections: [
      {
        heading: 'Why it has ten edges',
        paragraphs: [
          'Each of the five vertices is joined to the other four, which counts every edge twice: 5 × 4 / 2 = 10. In general the complete graph on n vertices has n(n − 1)/2 edges.',
        ],
      },
      {
        heading: 'Why it is not planar',
        paragraphs: [
          'A simple planar graph with n vertices has at most 3n − 6 edges when n is at least 3. For five vertices that is 9, and K5 has 10. One crossing is enough, though: K5 can be drawn with a single pair of edges crossing.',
          'With K3,3, it is one of the two graphs in Kuratowski’s theorem. Every graph that is not planar contains a subdivision of one of them.',
        ],
      },
      {
        heading: 'Walks around it',
        paragraphs: [
          'Every vertex has four edges, an even number, so you can trace all ten edges in one stroke and finish where you started. It also has 12 different Hamiltonian cycles.',
        ],
      },
      {
        heading: 'Other properties',
        paragraphs: [],
        list: [
          'Chromatic number 5: every vertex touches every other, so no two can share a colour',
          'Diameter 1, since any vertex is one step from any other',
          '125 spanning trees, by Cayley’s formula: 5 to the power 3',
          'Edge connectivity 4: take away any three edges and it is still in one piece',
        ],
      },
    ],
    related: ['utility-graph-k33', 'planar-graph-checker', 'eulerian-path-calculator'],
  },
  {
    slug: 'utility-graph-k33',
    title: 'Utility graph K3,3: is it planar? | Graphualize',
    description:
      'K3,3 is the three utilities puzzle: 6 vertices, 9 edges, bipartite and not planar. See the proof that the three houses problem has no solution.',
    heading: 'Utility graph K3,3',
    lede: 'Connect three houses to water, gas and electricity without crossing any pipes. The puzzle has no solution, and this graph is the reason.',
    kind: 'properties',
    start: 'K3,3',
    command: 'example:k33',
    sections: [
      {
        heading: 'The three utilities puzzle',
        paragraphs: [
          'Three houses and three utilities make six vertices. Each house needs a pipe from each utility, which makes nine edges. That is the complete bipartite graph K3,3, and asking for no crossings is asking whether it is planar.',
        ],
      },
      {
        heading: 'Why it cannot be done',
        paragraphs: [
          'Suppose there were a flat drawing. Euler’s formula, n − m + f = 2, gives 6 − 9 + f = 2, so it would have 5 faces.',
          'The graph is bipartite, so it has no triangles and every face has at least 4 edges around it. Each edge borders two faces, so 5 faces would need at least 5 × 4 / 2 = 10 edges. There are only 9, so the drawing cannot exist.',
          'With one crossing allowed, it can be done. It can also be drawn with no crossings on a doughnut or a coffee mug with a handle, which is how some versions of the puzzle are sold.',
        ],
      },
      {
        heading: 'Other properties',
        paragraphs: [],
        list: [
          'Chromatic number 2, one colour for the houses and one for the utilities',
          'Three edges at every vertex, and the shortest cycle has length 4',
          'It has 6 Hamiltonian cycles and 6 perfect matchings',
          'No Eulerian path, since all six vertices have odd degree',
          'With K5, it is one of the two graphs in Kuratowski’s theorem on planar graphs',
        ],
      },
    ],
    related: ['planar-graph-checker', 'complete-graph-k5', 'bipartite-graph-checker'],
  },
  {
    slug: 'seven-bridges-of-konigsberg',
    title: 'Seven bridges of Königsberg, explained | Graphualize',
    description:
      'Can you cross all seven bridges of Königsberg once each? See the graph Euler’s argument is about, count the odd vertices and find out why nobody could.',
    heading: 'Seven bridges of Königsberg',
    lede: 'Königsberg had two islands and seven bridges. Could you take a walk that crossed each bridge exactly once? In 1736 Leonhard Euler proved that nobody could.',
    kind: 'eulerian',
    start: 'example:konigsberg',
    command: 'example:konigsberg',
    sections: [
      {
        heading: 'Turning the city into a graph',
        paragraphs: [
          'Where you walk on land makes no difference to the question; only the bridges matter. So each piece of land becomes a vertex, and each bridge becomes an edge. There are four pieces of land: the two banks of the river and the two islands.',
          'Some pairs of land have two bridges between them, so the graph has parallel edges. That makes it a multigraph.',
        ],
      },
      {
        heading: 'Euler’s argument',
        paragraphs: [
          'Every time you pass through a piece of land you use two bridges, one to arrive and one to leave. So anywhere that is not the start or the end of the walk needs an even number of bridges.',
          'In Königsberg one island has five bridges, and each of the other three places has three. All four are odd, but a walk has only one start and one end. The walk is impossible.',
        ],
      },
      {
        heading: 'What would make it possible',
        paragraphs: [
          'Add one more bridge between any two places and both become even. That leaves two odd places, and the walk works if you start at one and finish at the other. Removing one bridge has the same effect.',
        ],
      },
      {
        heading: 'Why it matters',
        paragraphs: [
          'Euler’s paper is usually called the first in graph theory. It ignored distance and shape and kept only what is connected to what. The same rule now helps plan routes for postal rounds, street sweepers and snowploughs, which have to cover every street.',
          'The city is now Kaliningrad, in Russia, and not all of the seven bridges survive.',
        ],
      },
    ],
    related: ['eulerian-path-calculator', 'hamiltonian-cycle-finder', 'complete-graph-k5'],
  },
]

export const pageBySlug = (slug: PageSlug): PageContent => {
  const page = PAGES.find((entry) => entry.slug === slug)
  if (!page) throw new Error(`There is no page called "${slug}".`)
  return page
}
