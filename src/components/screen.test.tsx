import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GraphScope } from './GraphScope'
import { ScreenDeck } from './ScreenDeck'
import { docFromEdges } from '../graph/model/builder'
import { useEditor } from '../state/store'
import { useUi } from '../state/ui'

const editor = () => useEditor.getState()
const ui = () => useUi.getState()

const draw = (edges: string[]) => act(() => editor().replaceDocument(docFromEdges(edges), 'test'))

const PETERSEN = [
  ...[0, 1, 2, 3, 4].flatMap((i) => [`o${i}-o${(i + 1) % 5}`, `o${i}-i${i}`, `i${i}-i${(i + 2) % 5}`]),
]
// A star with a tail: one vertex of degree 3, one of degree 2, three leaves.
const SPIDER = ['a-b', 'a-c', 'a-d', 'd-e']

beforeEach(() => {
  editor().newDocument()
  useUi.setState({ lens: null, springs: false })
})

describe('the inspector’s display', () => {
  it('shows nothing for an empty graph', () => {
    const { container } = render(<GraphScope />)
    expect(container).toBeEmptyDOMElement()
  })

  it('names a graph it recognises, however it was drawn', () => {
    render(<GraphScope />)
    draw(PETERSEN)
    expect(screen.getByText('Petersen graph')).toBeInTheDocument()
    draw(['a-b', 'b-c', 'c-d', 'd-a'])
    expect(screen.getByText('Cycle')).toBeInTheDocument()
    expect(screen.getByText('C4')).toBeInTheDocument()
  })

  it('says nothing about a graph with no name', () => {
    render(<GraphScope />)
    draw([...SPIDER, 'e-f', 'f-g', 'g-e'])
    expect(screen.getByRole('region', { name: 'Graph readout' }).querySelector('.gz-wb-scope-name')).toBeNull()
  })

  it('counts the vertices of each degree, with a gap for a degree nobody has', () => {
    render(<GraphScope />)
    draw(['a-b', 'a-c', 'a-d', 'a-e'])
    const bars = screen.getAllByRole('button', { name: /^Degree/ })
    expect(bars.map((bar) => bar.getAttribute('aria-label'))).toEqual([
      'Degree 1: 4 vertices',
      'Degree 2: 0 vertices',
      'Degree 3: 0 vertices',
      'Degree 4: 1 vertex',
    ])
    expect(bars[1]).toBeDisabled()
  })

  it('shows the vertices behind a bar when it is pressed', async () => {
    const user = userEvent.setup()
    render(<GraphScope />)
    draw(SPIDER)
    const leaves = screen.getByRole('button', { name: 'Degree 1: 3 vertices' })
    await user.click(leaves)
    expect(leaves).toHaveAttribute('aria-pressed', 'true')
    const witness = editor().activeWitness?.witness
    expect(witness?.type).toBe('vertices')
    const labels = (witness?.type === 'vertices' ? witness.vertexIds : [])
      .map((id) => editor().graph.vertex(id)?.label)
      .sort()
    expect(labels).toEqual(['b', 'c', 'e'])
  })

  it('reads out the adjacency eigenvalues once the drawing has settled', async () => {
    render(<GraphScope />)
    draw(['a-b', 'b-c', 'c-a'])
    expect(
      await screen.findByRole('img', { name: 'Adjacency eigenvalues: −1 (×2), 2.' }),
    ).toBeInTheDocument()
  })
})

describe('the controls on the screen', () => {
  it('are not there until there is a graph', () => {
    const { container } = render(<ScreenDeck />)
    expect(container).toBeEmptyDOMElement()
  })

  it('switch the springs on and off', async () => {
    const user = userEvent.setup()
    render(<ScreenDeck />)
    draw(SPIDER)
    const springs = screen.getByRole('switch', { name: 'Springs' })
    expect(springs).toHaveAttribute('aria-checked', 'false')
    await user.click(springs)
    expect(ui().springs).toBe(true)
    expect(springs).toHaveAttribute('aria-checked', 'true')
  })

  it('pick one lens at a time, and a second press puts it away', async () => {
    const user = userEvent.setup()
    render(<ScreenDeck />)
    draw(SPIDER)
    await user.click(screen.getByRole('radio', { name: 'Degree' }))
    expect(ui().lens).toBe('degree')
    await user.click(screen.getByRole('radio', { name: 'Betweenness' }))
    expect(ui().lens).toBe('betweenness')
    expect(screen.getByRole('radio', { name: 'Degree' })).toHaveAttribute('aria-checked', 'false')
    await user.click(screen.getByRole('radio', { name: 'Betweenness' }))
    expect(ui().lens).toBeNull()
    expect(screen.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true')
  })

  it('print the lens’s least and greatest values beside its scale', async () => {
    const user = userEvent.setup()
    render(<ScreenDeck />)
    draw(SPIDER)
    await user.click(screen.getByRole('radio', { name: 'Degree' }))
    const ends = [...document.querySelectorAll('.gz-wb-deck-end')].map((end) => end.textContent)
    expect(ends).toEqual(['1', '3'])
  })

  it('say the lens is paused while a property is on show', async () => {
    const user = userEvent.setup()
    render(<ScreenDeck />)
    draw(SPIDER)
    await user.click(screen.getByRole('radio', { name: 'Degree' }))
    act(() => editor().setWitness('test', { type: 'vertices', vertexIds: [], caption: 'x' }))
    expect(screen.getByText('Paused while something else is on show.')).toBeInTheDocument()
  })
})
