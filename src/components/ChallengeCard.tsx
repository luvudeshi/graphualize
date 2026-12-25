import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react'
import {
  CHALLENGES,
  LEVEL_NAMES,
  challengeById,
  checkChallenge,
  graphProblem,
  type Challenge,
} from '../challenges/challenges'
import { useChallengeProgress } from '../challenges/progress'
import { useEditor } from '../state/store'
import { useUi } from '../state/ui'
import { ChevronIcon, CloseIcon, MinusIcon } from './Icons'
import '../styles/challenge.css'

/** The next challenge not yet solved, looking onward from `from` and round. */
const nextUnsolved = (from: number, solved: ReadonlySet<string>): Challenge | null => {
  for (let step = 1; step < CHALLENGES.length; step++) {
    const candidate = CHALLENGES[(from + step) % CHALLENGES.length]!
    if (!solved.has(candidate.id)) return candidate
  }
  return null
}

/**
 * The card for one challenge. It is deliberately not remounted when the
 * challenge changes: the keys stay the same elements, so keyboard focus stays
 * on "next" while stepping through the list.
 */
const Card = ({ challenge }: { challenge: Challenge }) => {
  const graph = useEditor((s) => s.graph)
  const setChallenge = useUi((s) => s.setChallenge)
  const solvedSet = useChallengeProgress((s) => s.solved)
  const mark = useChallengeProgress((s) => s.mark)
  // On a phone the screen is too small to hold the whole card and a drawing,
  // so it starts folded down to its title and lamps.
  const [minimised, setMinimised] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 47.99rem)').matches,
  )
  // The hint is open for one challenge at a time, so it is folded away again
  // whenever a different challenge is put up.
  const [hintFor, setHintFor] = useState<string | null>(null)
  const hintOpen = hintFor === challenge.id
  const titleId = useId()
  const hintId = useId()

  // Re-read on every edit: the store makes a new Graph whenever the document
  // changes, and the checks are a millisecond or two at the very most.
  const { met, solved } = useMemo(() => checkChallenge(challenge, graph), [challenge, graph])
  const problem = useMemo(() => graphProblem(graph), [graph])

  // Solving is remembered the moment it happens; marking twice is a no-op.
  useEffect(() => {
    if (solved) mark(challenge.id)
  }, [solved, challenge.id, mark])

  const index = CHALLENGES.indexOf(challenge)
  const previous = CHALLENGES[index - 1]
  const next = CHALLENGES[index + 1]
  const onward = nextUnsolved(index, solvedSet)
  const total = met.length
  const count = met.filter(Boolean).length
  const solvedBefore = !solved && solvedSet.has(challenge.id)
  const everySolved = CHALLENGES.every((c) => solvedSet.has(c.id))

  const legend = [
    LEVEL_NAMES[challenge.level],
    `${index + 1} of ${CHALLENGES.length}`,
    ...(solvedBefore ? ['solved before'] : []),
  ].join(' · ')

  const bank = (
    <span className="gz-wb-ch-bank" aria-hidden="true">
      {met.map((on, i) => (
        <span
          key={i}
          className="gz-led"
          data-on={on}
          style={{ '--gz-i': i } as CSSProperties}
        />
      ))}
      <span className="gz-wb-ch-count">
        {count}/{total}
      </span>
    </span>
  )

  const closeKey = (
    <button
      type="button"
      className="gz-btn gz-btn-ghost gz-wb-ch-icon"
      aria-label="Close challenge"
      title="Close challenge"
      onClick={() => setChallenge(null)}
    >
      <CloseIcon width={14} height={14} />
    </button>
  )

  // What a screen reader hears as the drawing changes. Unchanged text is not
  // read again, so this speaks only when a lamp lights or goes out.
  const status = solved
    ? `Challenge solved: ${challenge.title}. All ${total} conditions are met.`
    : `${challenge.title}: ${count} of ${total} conditions met.`

  return (
    <section
      className="gz-wb-ch-seat gz-anim-pop"
      data-min={minimised}
      aria-labelledby={titleId}
    >
      <div className="gz-wb-ch gz-glass" data-min={minimised} data-solved={solved}>
        <header className="gz-wb-ch-head">
          {bank}
          <div className="gz-wb-ch-heading">
            <h2 id={titleId} className="gz-wb-ch-title">
              {challenge.title}
            </h2>
            {!minimised && <span className="gz-wb-ch-legend">{legend}</span>}
          </div>
          <div className="gz-wb-ch-tools">
            {minimised ? (
              <button
                type="button"
                className="gz-btn gz-btn-ghost gz-wb-ch-icon"
                data-turn="down"
                aria-label="Expand challenge"
                title="Expand challenge"
                onClick={() => setMinimised(false)}
              >
                <ChevronIcon width={14} height={14} />
              </button>
            ) : (
              <button
                type="button"
                className="gz-btn gz-btn-ghost gz-wb-ch-icon"
                aria-label="Minimise challenge"
                title="Minimise challenge"
                onClick={() => setMinimised(true)}
              >
                <MinusIcon width={14} height={14} />
              </button>
            )}
            {closeKey}
          </div>
        </header>

        {!minimised && (
          <>
            {/* Keyed, so a new goal comes up into place when the challenge changes. */}
            <p key={challenge.id} className="gz-wb-ch-goal gz-anim-in">
              {challenge.goal}
            </p>

            {problem && <p className="gz-wb-ch-problem">{problem}</p>}

            <ul className="gz-wb-ch-conds" aria-label="Conditions">
              {challenge.conditions.map((condition, i) => (
                <li key={condition.label} className="gz-wb-ch-cond" data-met={met[i]}>
                  <span className="gz-led" data-on={met[i]} aria-hidden="true" />
                  <span>
                    {condition.label}
                    <span className="sr-only">: {met[i] ? 'met' : 'not yet'}</span>
                  </span>
                </li>
              ))}
            </ul>

            {solved ? (
              <p className="gz-wb-ch-solved">
                <strong>Solved</strong>
                <span>
                  {everySolved
                    ? `That is all ${CHALLENGES.length} of them.`
                    : `All ${total} conditions hold at once.`}
                </span>
              </p>
            ) : (
              hintOpen && (
                <p id={hintId} className="gz-wb-ch-hint">
                  {challenge.hint}
                </p>
              )
            )}

            <footer className="gz-wb-ch-sill">
              {!solved && (
                <button
                  type="button"
                  className="gz-btn gz-wb-ch-key"
                  aria-expanded={hintOpen}
                  aria-controls={hintOpen ? hintId : undefined}
                  onClick={() => setHintFor(hintOpen ? null : challenge.id)}
                >
                  Hint
                </button>
              )}
              <button
                type="button"
                className="gz-btn gz-wb-ch-key"
                onClick={() => useUi.getState().openDialog('challenges')}
              >
                All challenges
              </button>
              <div className="gz-wb-ch-sill-end">
                <button
                  type="button"
                  className="gz-btn gz-btn-ghost gz-wb-ch-icon"
                  data-turn="back"
                  aria-label="Previous challenge"
                  title="Previous challenge"
                  disabled={!previous}
                  onClick={() => previous && setChallenge(previous.id)}
                >
                  <ChevronIcon width={14} height={14} />
                </button>
                {solved && onward ? (
                  // Solved: the way on is the one orange key, and it skips
                  // whatever has been solved already.
                  <button
                    type="button"
                    className="gz-btn gz-btn-primary gz-wb-ch-key"
                    onClick={() => setChallenge(onward.id)}
                  >
                    Next challenge
                  </button>
                ) : (
                  <button
                    type="button"
                    className="gz-btn gz-btn-ghost gz-wb-ch-icon"
                    aria-label="Next challenge"
                    title="Next challenge"
                    disabled={!next}
                    onClick={() => next && setChallenge(next.id)}
                  >
                    <ChevronIcon width={14} height={14} />
                  </button>
                )}
              </div>
            </footer>
          </>
        )}

        <p className="sr-only" aria-live="polite">
          {status}
        </p>
      </div>
      {solved && <span className="gz-wb-ch-ping" aria-hidden="true" />}
    </section>
  )
}

/**
 * The challenge being attempted, floating at the top centre of the screen.
 * It expects to be an absolutely positioned child of the screen container,
 * beside the canvas; only its own box takes the pointer. Renders nothing
 * while no challenge is active.
 */
export const ChallengeCard = () => {
  const challengeId = useUi((s) => s.challengeId)
  const challenge = challengeId ? challengeById(challengeId) : undefined
  if (!challenge) return null

  return (
    <div className="gz-wb-ch-wrap">
      <Card challenge={challenge} />
    </div>
  )
}
