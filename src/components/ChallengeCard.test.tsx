import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChallengeCard } from './ChallengeCard'
import { ChallengesDialog } from './ChallengesDialog'
import { CHALLENGES, challengeById } from '../challenges/challenges'
import { CHALLENGE_PROGRESS_KEY, loadSolved, useChallengeProgress } from '../challenges/progress'
import { docFromEdges } from '../graph/model/builder'
import { useEditor } from '../state/store'
import { useUi } from '../state/ui'

const editor = () => useEditor.getState()
const ui = () => useUi.getState()
const progress = () => useChallengeProgress.getState()

/** Puts a graph on the canvas the way a load or a generator would. */
const draw = (edges: string[], options?: { directed?: boolean }) =>
  act(() => editor().replaceDocument(docFromEdges(edges, options), 'test'))

const start = (id: string) => act(() => ui().setChallenge(id))

/** The condition rows, as [label, lit] pairs. */
const lamps = () =>
  within(screen.getByRole('list', { name: 'Conditions' }))
    .getAllByRole('listitem')
    .map((row) => [
      row.textContent,
      row.querySelector('.gz-led')?.getAttribute('data-on') === 'true',
    ])

// A tree on 7 vertices with 4 leaves, and the same path without its branches.
const FOUR_LEAVES = ['a-b', 'b-c', 'c-d', 'd-e', 'b-f', 'd-g']
const PATH_7 = ['a-b', 'b-c', 'c-d', 'd-e', 'e-f', 'f-g']
const TWO_TRIANGLES = ['a-b', 'b-c', 'c-a', 'd-e', 'e-f', 'f-d']

beforeEach(() => {
  window.localStorage.clear()
  editor().newDocument()
  useUi.setState({ dialog: null, challengeId: null })
  useChallengeProgress.setState({ solved: new Set() })
})

describe('ChallengeCard', () => {
  it('renders nothing while no challenge is active', () => {
    const { container } = render(<ChallengeCard />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing for an id that is not a challenge', () => {
    useUi.setState({ challengeId: 'no-such-challenge' })
    const { container } = render(<ChallengeCard />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the title, the goal and every condition, none of them lit', () => {
    render(<ChallengeCard />)
    start('four-leaves')
    const challenge = challengeById('four-leaves')!

    expect(screen.getByRole('heading', { name: challenge.title })).toBeInTheDocument()
    expect(screen.getByText(challenge.goal)).toBeInTheDocument()
    expect(screen.getByText('Warm-up · 1 of 16')).toBeInTheDocument()
    expect(lamps()).toEqual(challenge.conditions.map((c) => [`${c.label}: not yet`, false]))
    // The hint is there to be asked for, not shown.
    expect(screen.queryByText(challenge.hint)).not.toBeInTheDocument()
    expect(screen.queryByText('Solved')).not.toBeInTheDocument()
  })

  it('lights each lamp as soon as the graph on the canvas meets its condition', () => {
    render(<ChallengeCard />)
    start('four-leaves')

    draw(PATH_7)
    expect(lamps()).toEqual([
      ['Has 7 vertices: met', true],
      ['Is a tree: connected, with no cycle: met', true],
      ['Exactly 4 vertices have degree 1: not yet', false],
    ])
    expect(screen.getByText('Four leaves: 2 of 3 conditions met.')).toHaveAttribute(
      'aria-live',
      'polite',
    )
    expect(progress().solved.size).toBe(0)

    draw(FOUR_LEAVES)
    expect(lamps().map(([, lit]) => lit)).toEqual([true, true, true])
  })

  it('marks the challenge solved, says so, and offers the next one', async () => {
    const user = userEvent.setup()
    render(<ChallengeCard />)
    start('four-leaves')
    draw(FOUR_LEAVES)

    expect(screen.getByText('Solved')).toBeInTheDocument()
    expect(
      screen.getByText('Challenge solved: Four leaves. All 3 conditions are met.'),
    ).toHaveAttribute('aria-live', 'polite')
    expect([...progress().solved]).toEqual(['four-leaves'])
    expect([...loadSolved()]).toEqual(['four-leaves'])
    expect(JSON.parse(window.localStorage.getItem(CHALLENGE_PROGRESS_KEY)!)).toEqual([
      'four-leaves',
    ])
    // A solved challenge needs no hint.
    expect(screen.queryByRole('button', { name: 'Hint' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next challenge' }))
    expect(ui().challengeId).toBe(CHALLENGES[1]!.id)
    expect(screen.getByRole('heading', { name: CHALLENGES[1]!.title })).toBeInTheDocument()
    // The same drawing does not solve the next one.
    expect(screen.queryByText('Solved')).not.toBeInTheDocument()
  })

  it('stays marked once the drawing is changed, and says it was solved before', () => {
    render(<ChallengeCard />)
    start('four-leaves')
    draw(FOUR_LEAVES)
    draw(PATH_7)

    expect(screen.queryByText('Solved')).not.toBeInTheDocument()
    expect([...progress().solved]).toEqual(['four-leaves'])
    expect(screen.getByText('Warm-up · 1 of 16 · solved before')).toBeInTheDocument()
  })

  it('skips challenges already solved when moving on from a solved one', async () => {
    const user = userEvent.setup()
    useChallengeProgress.setState({ solved: new Set([CHALLENGES[1]!.id]) })
    render(<ChallengeCard />)
    start('four-leaves')
    draw(FOUR_LEAVES)

    await user.click(screen.getByRole('button', { name: 'Next challenge' }))
    expect(ui().challengeId).toBe(CHALLENGES[2]!.id)
  })

  it('says why nothing can light on a graph it cannot judge', () => {
    render(<ChallengeCard />)
    start('regular-in-two-pieces')

    draw(TWO_TRIANGLES)
    expect(screen.getByText('Solved')).toBeInTheDocument()

    draw(['a->b', 'b->c', 'c->a', 'd->e', 'e->f', 'f->d'], { directed: true })
    expect(screen.queryByText('Solved')).not.toBeInTheDocument()
    expect(lamps().map(([, lit]) => lit)).toEqual([false, false, false])
    expect(screen.getByText(/This graph is directed/)).toBeInTheDocument()
  })

  it('reveals the hint on request and folds it away for the next challenge', async () => {
    const user = userEvent.setup()
    render(<ChallengeCard />)
    start('four-leaves')
    const hint = challengeById('four-leaves')!.hint
    const key = screen.getByRole('button', { name: 'Hint' })

    expect(key).toHaveAttribute('aria-expanded', 'false')
    await user.click(key)
    expect(key).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(hint)).toBeInTheDocument()

    await user.click(key)
    expect(screen.queryByText(hint)).not.toBeInTheDocument()

    await user.click(key)
    await user.click(screen.getByRole('button', { name: 'Next challenge' }))
    expect(screen.getByRole('button', { name: 'Hint' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(CHALLENGES[1]!.hint)).not.toBeInTheDocument()
  })

  it('steps to the next and previous challenge, stopping at either end', async () => {
    const user = userEvent.setup()
    render(<ChallengeCard />)
    start(CHALLENGES[0]!.id)

    expect(screen.getByRole('button', { name: 'Previous challenge' })).toBeDisabled()
    const next = screen.getByRole('button', { name: 'Next challenge' })
    await user.click(next)
    expect(ui().challengeId).toBe(CHALLENGES[1]!.id)
    // The key is the same element, so the keyboard stays on it.
    expect(next).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Previous challenge' }))
    expect(ui().challengeId).toBe(CHALLENGES[0]!.id)

    start(CHALLENGES[CHALLENGES.length - 1]!.id)
    expect(screen.getByRole('button', { name: 'Next challenge' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Previous challenge' })).toBeEnabled()
  })

  it('closes', async () => {
    const user = userEvent.setup()
    const { container } = render(<ChallengeCard />)
    start('four-leaves')

    await user.click(screen.getByRole('button', { name: 'Close challenge' }))
    expect(ui().challengeId).toBeNull()
    expect(container).toBeEmptyDOMElement()
  })

  it('folds to a strip of title and lamps, and back', async () => {
    const user = userEvent.setup()
    const { container } = render(<ChallengeCard />)
    start('four-leaves')
    draw(PATH_7)
    const challenge = challengeById('four-leaves')!

    await user.click(screen.getByRole('button', { name: 'Minimise challenge' }))
    expect(screen.getByRole('heading', { name: challenge.title })).toBeInTheDocument()
    expect(screen.queryByText(challenge.goal)).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Conditions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hint' })).not.toBeInTheDocument()
    // The bank in the head still shows which lamps are lit, and the count.
    const bank = [...container.querySelectorAll('.gz-wb-ch-bank .gz-led')]
    expect(bank.map((lamp) => lamp.getAttribute('data-on'))).toEqual(['true', 'true', 'false'])
    expect(screen.getByText('2/3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close challenge' })).toBeInTheDocument()

    // Solving while folded still counts.
    draw(FOUR_LEAVES)
    expect([...progress().solved]).toEqual(['four-leaves'])

    const expand = screen.getByRole('button', { name: 'Expand challenge' })
    await user.click(expand)
    expect(screen.getByText(challenge.goal)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Minimise challenge' })).toHaveFocus()
  })

  it('opens the list of challenges', async () => {
    const user = userEvent.setup()
    render(<ChallengeCard />)
    start('four-leaves')

    await user.click(screen.getByRole('button', { name: 'All challenges' }))
    expect(ui().dialog).toBe('challenges')
  })

  it('takes the pointer only on the card itself', () => {
    const { container } = render(<ChallengeCard />)
    start('four-leaves')
    // The wrapper spans the screen and must let the canvas through; the
    // stylesheet does that by these two classes.
    expect(container.firstElementChild).toHaveClass('gz-wb-ch-wrap')
    expect(container.querySelector('.gz-wb-ch-seat')).toContainElement(
      screen.getByRole('heading', { name: 'Four leaves' }),
    )
  })

  it('says so when the last unsolved challenge is solved', () => {
    useChallengeProgress.setState({
      solved: new Set(CHALLENGES.filter((c) => c.id !== 'four-leaves').map((c) => c.id)),
    })
    render(<ChallengeCard />)
    start('four-leaves')
    draw(FOUR_LEAVES)

    expect(screen.getByText(`That is all ${CHALLENGES.length} of them.`)).toBeInTheDocument()
    // Nothing is left to move on to, so the orange key is not offered.
    expect(screen.getByRole('button', { name: 'Next challenge' })).not.toHaveClass(
      'gz-btn-primary',
    )
  })
})

describe('ChallengesDialog', () => {
  it('is closed until the challenges dialog is asked for', () => {
    render(<ChallengesDialog />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    act(() => ui().openDialog('challenges'))
    expect(screen.getByRole('dialog', { name: 'Challenges' })).toBeInTheDocument()
  })

  it('lists every challenge under its level, with the tally of those solved', () => {
    useChallengeProgress.setState({ solved: new Set(['four-leaves', 'paired-off', 'stale-id']) })
    useUi.setState({ dialog: 'challenges' })
    render(<ChallengesDialog />)

    expect(screen.getByText(`2 of ${CHALLENGES.length} solved`)).toBeInTheDocument()
    for (const name of ['Warm-up', 'Course', 'Hard']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument()
    }
    for (const c of CHALLENGES) {
      const row = screen.getByRole('button', { name: new RegExp(`^${c.title}`) })
      expect(within(row).getByText(c.goal)).toBeInTheDocument()
      const solved = c.id === 'four-leaves' || c.id === 'paired-off'
      expect(row.querySelector('.gz-led')).toHaveAttribute('data-on', String(solved))
      expect(row).toHaveTextContent(solved ? /solved$/ : /not solved yet$/)
    }
  })

  it('puts the chosen challenge on the card, closes, and leaves the graph alone', async () => {
    const user = userEvent.setup()
    draw(TWO_TRIANGLES)
    const before = editor().doc
    useUi.setState({ dialog: 'challenges', challengeId: 'four-leaves' })
    render(
      <>
        <ChallengeCard />
        <ChallengesDialog />
      </>,
    )

    expect(screen.getByRole('button', { name: /^Four leaves/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
    await user.click(screen.getByRole('button', { name: /^Regular, in two pieces/ }))

    expect(ui().dialog).toBeNull()
    expect(ui().challengeId).toBe('regular-in-two-pieces')
    expect(editor().doc).toBe(before)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The graph already on the canvas happens to solve it, and the card says so.
    expect(screen.getByRole('heading', { name: 'Regular, in two pieces' })).toBeInTheDocument()
    expect(screen.getByText('Solved')).toBeInTheDocument()
  })
})
