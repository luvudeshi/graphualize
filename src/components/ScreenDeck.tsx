import { useEditor } from '../state/store'
import { useUi, type LensId } from '../state/ui'
import { memoByStructure } from '../graph/cache'
import { MEASURE_NAMES, measure } from '../graph/properties/centrality'
import { SPRING_BODY_LIMIT } from '../graph/springs'

const LENSES: LensId[] = ['degree', 'eccentricity', 'closeness', 'betweenness']

/**
 * The controls mounted on the screen itself, at its lower left: the springs
 * switch, and the lens keys with the scale they colour by.
 */
export const ScreenDeck = () => {
  const graph = useEditor((s) => s.graph)
  const busy = useEditor((s) => s.algorithm !== null || s.activeWitness !== null)
  const lens = useUi((s) => s.lens)
  const setLens = useUi((s) => s.setLens)
  const springs = useUi((s) => s.springs)
  const setSprings = useUi((s) => s.setSprings)

  if (graph.order === 0) return null

  const reading = lens
    ? memoByStructure(`lens:${lens}`, graph.structureKey(), () => measure(graph, lens))
    : null
  const tooLarge = graph.order > SPRING_BODY_LIMIT

  return (
    <div className="gz-wb-deck gz-anim-in">
      {lens && (
        <div className="gz-wb-deck-scale" data-paused={busy || undefined}>
          {reading ? (
            <>
              <span className="gz-wb-deck-end">{reading.format(reading.min)}</span>
              <span className="gz-wb-deck-ramp" aria-hidden="true" />
              <span className="gz-wb-deck-end">{reading.format(reading.max)}</span>
              <span className="gz-wb-deck-meaning">
                {busy ? 'Paused while something else is on show.' : reading.meaning}
              </span>
            </>
          ) : (
            <span className="gz-wb-deck-meaning">This graph is too large for a lens.</span>
          )}
        </div>
      )}
      <div className="gz-glass gz-wb-deck-strip">
        <button
          type="button"
          role="switch"
          aria-checked={springs}
          disabled={tooLarge}
          onClick={() => setSprings(!springs)}
          className="gz-switch gz-wb-deck-switch"
          title={
            tooLarge
              ? `Springs work up to ${SPRING_BODY_LIMIT} vertices.`
              : 'Edges become springs: drag a vertex and the rest follow.'
          }
        >
          <span className="gz-switch-track" aria-hidden="true" />
          Springs
        </button>
        <span className="gz-wb-deck-rule" aria-hidden="true" />
        <div className="gz-wb-deck-lenses" role="radiogroup" aria-label="Lens">
          <span className="gz-wb-deck-legend" aria-hidden="true">
            lens
          </span>
          <button
            type="button"
            role="radio"
            aria-checked={lens === null}
            className="gz-wb-deck-key"
            onClick={() => setLens(null)}
          >
            Off
          </button>
          {LENSES.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={lens === id}
              className="gz-wb-deck-key"
              onClick={() => setLens(lens === id ? null : id)}
            >
              {MEASURE_NAMES[id]}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
