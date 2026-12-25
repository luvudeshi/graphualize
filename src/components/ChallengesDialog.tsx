import { CHALLENGES, LEVEL_NAMES, type Challenge } from '../challenges/challenges'
import { useChallengeProgress } from '../challenges/progress'
import { useUi } from '../state/ui'
import { Dialog } from './Dialog'
import '../styles/challenge.css'

const LEVELS: Challenge['level'][] = [1, 2, 3]

/**
 * Every challenge, grouped by level, with a lamp lit beside each one already
 * solved. Choosing one puts it on the screen's card and leaves the graph on
 * the canvas as it is. Open while the UI's dialog is `'challenges'`.
 */
export const ChallengesDialog = () => {
  const open = useUi((s) => s.dialog === 'challenges')
  const close = useUi((s) => s.closeDialog)
  const challengeId = useUi((s) => s.challengeId)
  const setChallenge = useUi((s) => s.setChallenge)
  const solved = useChallengeProgress((s) => s.solved)

  // Counted against the list, so an id stored by an older version of the list
  // can never make the tally read more than there are.
  const solvedCount = CHALLENGES.filter((c) => solved.has(c.id)).length

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Challenges"
      description="Drawing puzzles, checked as you draw. Each lamp lights the moment its condition holds."
      width="max-w-2xl"
    >
      <div className="gz-wb-ch-tally">
        <span className="gz-wb-ch-bank" aria-hidden="true">
          {CHALLENGES.map((c) => (
            <span key={c.id} className="gz-led" data-on={solved.has(c.id)} />
          ))}
        </span>
        <p className="gz-wb-ch-tally-text">
          {solvedCount} of {CHALLENGES.length} solved
        </p>
      </div>

      {LEVELS.map((level) => {
        const entries = CHALLENGES.filter((c) => c.level === level)
        const done = entries.filter((c) => solved.has(c.id)).length
        return (
          <section key={level} className="gz-wb-ch-level">
            <h3 className="gz-wb-ch-level-name">
              {LEVEL_NAMES[level]}
              <span className="gz-wb-ch-level-count" aria-hidden="true">
                {done}/{entries.length}
              </span>
            </h3>
            <ul className="gz-wb-ch-list">
              {entries.map((c) => {
                const isSolved = solved.has(c.id)
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="gz-wb-ch-row"
                      aria-current={c.id === challengeId ? 'true' : undefined}
                      onClick={() => {
                        setChallenge(c.id)
                        close()
                      }}
                    >
                      <span className="gz-led" data-on={isSolved} aria-hidden="true" />
                      <span className="gz-wb-ch-row-text">
                        <span className="gz-wb-ch-row-title">{c.title}</span>
                        <span className="gz-wb-ch-row-goal">{c.goal}</span>
                      </span>
                      {isSolved ? (
                        <span className="gz-wb-ch-row-state">solved</span>
                      ) : (
                        <span className="sr-only">not solved yet</span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </Dialog>
  )
}
