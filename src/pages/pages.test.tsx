import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Graph } from '../graph/model/graph'
import { decodeShareCode } from '../graph/serialization/link'
import { SearchPage } from './SearchPage'
import { PAGES, pageBySlug } from './content'
import { PAGE_LINKS, pageHref, slugFromPath } from './site'
import { PAGE_VERTEX_LIMIT, readInput, solve, type SolverKind } from './solve'

afterEach(() => vi.unstubAllGlobals())

const solved = (kind: SolverKind, input: string, from?: string) => {
  const read = readInput(input, kind)
  if (!read.ok) throw new Error(read.reason)
  return solve(kind, new Graph(read.doc), from)
}
const row = (solution: ReturnType<typeof solved>, label: string) =>
  solution.rows.find((entry) => entry.label === label)?.value

describe('the pages', () => {
  it('has text for every page that is linked to, and links to every page', () => {
    expect(PAGES.map((page) => page.slug)).toEqual(PAGE_LINKS.map((page) => page.slug))
  })

  it('gives each page a title and summary of its own that a search result can show whole', () => {
    expect(new Set(PAGES.map((page) => page.title)).size).toBe(PAGES.length)
    expect(new Set(PAGES.map((page) => page.description)).size).toBe(PAGES.length)
    for (const page of PAGES) {
      expect(page.title.length, page.slug).toBeLessThanOrEqual(65)
      expect(page.description.length, page.slug).toBeLessThanOrEqual(160)
      expect(page.description.length, page.slug).toBeGreaterThan(100)
    }
  })

  it('relates each page to others, never to itself', () => {
    for (const page of PAGES) {
      expect(page.related, page.slug).not.toContain(page.slug)
      expect(page.related.length).toBeGreaterThan(1)
    }
  })

  it('can read every graph it offers', () => {
    for (const page of PAGES) {
      for (const input of [page.start, ...(page.tries ?? []).map((entry) => entry.input)]) {
        expect(readInput(input, page.kind), `${page.slug}: ${input}`).toMatchObject({ ok: true })
      }
    }
  })

  it('finds a page by its address and nothing else', () => {
    expect(slugFromPath('/petersen-graph')).toBe('petersen-graph')
    expect(slugFromPath('/petersen-graph/')).toBe('petersen-graph')
    expect(slugFromPath('/petersen-graph.html')).toBe('petersen-graph')
    expect(slugFromPath('/')).toBeNull()
    expect(slugFromPath('/Users/alice/Graphualize.html')).toBeNull()
  })

  it('leads to the site from a copy opened from disk', () => {
    expect(pageHref('petersen-graph')).toBe('/petersen-graph')
    vi.stubGlobal('location', new URL('file:///Users/alice/Graphualize.html'))
    expect(pageHref('petersen-graph')).toMatch(/^https:\/\/.+\/petersen-graph$/)
  })
})

/* What the text of the pages says, held to what the code works out. */
describe('the claims on the pages', () => {
  it('has the Petersen graph right', () => {
    const petersen = solved('properties', 'Petersen')
    expect(Object.fromEntries(petersen.rows.map((r) => [r.label, r.value]))).toMatchObject({
      vertices: '10',
      edges: '15',
      degree: '3, regular',
      'chromatic number': '3',
      girth: '5',
      diameter: '2',
      planar: 'no',
      'Hamiltonian cycle': 'no',
    })
    expect(solved('hamiltonian', 'Petersen').answer).toBe('Has a Hamiltonian path, but no cycle')
  })

  it('has K5 and K3,3 right', () => {
    const k5 = solved('properties', 'K5')
    expect([row(k5, 'edges'), row(k5, 'chromatic number'), row(k5, 'diameter')]).toEqual(['10', '5', '1'])
    expect([row(k5, 'planar'), row(k5, 'Eulerian circuit')]).toEqual(['no', 'yes'])
    const k33 = solved('properties', 'K3,3')
    expect([row(k33, 'edges'), row(k33, 'chromatic number'), row(k33, 'girth')]).toEqual(['9', '2', '4'])
    expect([row(k33, 'planar'), row(k33, 'bipartite')]).toEqual(['no', 'yes'])
    expect(solved('eulerian', 'K3,3').answer).toBe('No Eulerian path')
  })

  it('has the bridges right: four odd places, and one more or fewer bridge fixes it', () => {
    const read = readInput('example:konigsberg', 'eulerian')
    if (!read.ok) throw new Error(read.reason)
    const graph = new Graph(read.doc)
    expect(graph.vertexIds.map((id) => graph.degree(id)).sort()).toEqual([3, 3, 3, 5])
    expect(solve('eulerian', graph).answer).toBe('No Eulerian path')
    for (const removed of read.doc.edges) {
      const fewer = new Graph({ ...read.doc, edges: read.doc.edges.filter((e) => e !== removed) })
      expect(solve('eulerian', fewer).answer).toBe('Has an Eulerian path, but no circuit')
    }
  })
})

describe('the calculators', () => {
  it('colours a graph properly with as many colours as it says', () => {
    const read = readInput('W6', 'chromatic')
    if (!read.ok) throw new Error(read.reason)
    const graph = new Graph(read.doc)
    const { answer, classes } = solve('chromatic', graph)
    expect(answer).toBe(`Chromatic number ${new Set(Object.values(classes!)).size}`)
    for (const edge of graph.edges) expect(classes![edge.source]).not.toBe(classes![edge.target])
  })

  it('names both sides, or an odd cycle', () => {
    const two = solved('bipartite', 'A-X, B-X, B-Y')
    expect([two.answer, row(two, 'one side'), row(two, 'other side')]).toEqual([
      'Bipartite',
      'A, B',
      'X, Y',
    ])
    const odd = solved('bipartite', 'C7')
    expect([odd.answer, odd.marked?.size]).toEqual(['Not bipartite', 7])
  })

  it('counts the faces of a planar graph', () => {
    expect(row(solved('planar', 'Q3'), 'faces when drawn flat')).toBe('6')
    expect(row(solved('planar', 'K5'), 'faces when drawn flat')).toBeUndefined()
  })

  it('walks every edge of an Eulerian circuit', () => {
    const circuit = solved('eulerian', 'A-B, B-C, C-A, C-D, D-E, E-C')
    expect(circuit.answer).toBe('Has an Eulerian circuit')
    expect(row(circuit, 'walk')?.split(' ')).toHaveLength(7)
  })

  it('marks one edge for each step of a Hamiltonian cycle', () => {
    expect(solved('hamiltonian', 'Q3').marked?.size).toBe(8)
    expect(solved('hamiltonian', 'K3,4').answer).toBe('Has a Hamiltonian path, but no cycle')
  })

  it('finds shortest paths from the chosen vertex', () => {
    const roads = 'A-B:4, A-C:1, C-B:2, B-D:5, C-D:8, D-E:3'
    expect(solved('dijkstra', roads).rows).toEqual([
      { label: 'A C', value: '1' },
      { label: 'A C B', value: '3' },
      { label: 'A C B D', value: '8' },
      { label: 'A C B D E', value: '11' },
    ])
    expect(solved('dijkstra', roads, 'E').answer).toBe('Shortest paths from E')
  })

  it('keeps to one-way edges, and will not run on a negative one', () => {
    const oneWay = solved('dijkstra', 'A->B:2, C->B:1')
    expect(oneWay.rows).toEqual([{ label: 'A B', value: '2' }])
    expect(oneWay.reason).toContain('no route to C')
    expect(solved('dijkstra', 'A-B:-2, B-C:1').answer).toBe('Dijkstra cannot run here')
  })

  it('reads a matrix, and says what is wrong with one it cannot', () => {
    expect(solved('matrix', '0 1 1\n1 0 0\n1 0 0').answer).toBe('3 vertices, 2 edges')
    expect(solved('matrix', '0 1\n0 0').reason).toContain('directed')
    expect(readInput('0 1\n1', 'matrix')).toMatchObject({ ok: false })
  })

  it('sends a graph past its limit to the workbench', () => {
    const large = readInput(`C${PAGE_VERTEX_LIMIT + 1}`, 'chromatic')
    expect(large).toMatchObject({ ok: false, reason: expect.stringContaining('workbench') })
  })
})

describe('a page on screen', () => {
  it('answers as a graph is typed, and holds the last answer through a half-typed one', async () => {
    const user = userEvent.setup()
    render(<SearchPage page={pageBySlug('chromatic-number-calculator')} />)
    expect(screen.getByText('Chromatic number 3')).toBeInTheDocument()

    const field = screen.getByRole('textbox', { name: 'Graph' })
    await user.clear(field)
    expect(screen.getByRole('status')).toHaveTextContent('Type edges such as')
    expect(screen.getByText('Chromatic number 3')).toBeInTheDocument()

    await user.type(field, 'A-B, B-C')
    expect(await screen.findByText('Chromatic number 2')).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('opens the graph that was typed', async () => {
    const user = userEvent.setup()
    render(<SearchPage page={pageBySlug('bipartite-graph-checker')} />)
    const field = screen.getByRole('textbox', { name: 'Graph' })
    await user.clear(field)
    await user.type(field, 'P-Q, Q-R')
    const link = screen.getByRole('link', { name: 'Open in the workbench' })
    await waitFor(async () => {
      const opened = await decodeShareCode(link.getAttribute('href')!.split('?d=')[1])
      expect(opened.ok && opened.document.vertices.map((v) => v.label)).toEqual(['P', 'Q', 'R'])
    })
  })

  it('has nothing to type on a page about one graph', () => {
    render(<SearchPage page={pageBySlug('petersen-graph')} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('link', { name: 'Open in the workbench' })).toHaveAttribute(
      'href',
      '/#/graph?g=example%3Apetersen',
    )
  })
})
