import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/store'
import { Graph } from '../graph/model/graph'
import type { GraphDocument, VertexId } from '../graph/model/types'
import { LIGHT_SVG_THEME, toSvg } from '../graph/serialization/svg'
import { PLANS, price } from '../pro/plans'
import { printHtml, solutionHtml } from '../pro/print'
import { fetchSolution, isProOffered, passDate, usePro } from '../pro/store'
import { useEditor } from '../state/store'
import { useUi } from '../state/ui'
import type { SolutionResponse } from '../worked/server'
import { TOPICS, type Figure, type TopicId } from '../worked/solutions'
import { Dialog } from './Dialog'
import '../styles/solutions.css'

/** Fills for a colouring, light enough for dark lettering on screen and on paper. */
const FILLS = ['#f6b48f', '#a9cbb7', '#f0d58a', '#b9c4dd', '#dcb6c8', '#c9c2b2', '#9fd0d6', '#d9dd9a']

const figureSvg = (graph: Graph, figure?: Figure): string =>
  toSvg(graph, {
    theme: LIGHT_SVG_THEME,
    transparent: true,
    vertexFills: figure?.classes
      ? Object.fromEntries(
          Object.entries(figure.classes).map(([id, n]) => [id, FILLS[n % FILLS.length]!]),
        )
      : undefined,
    highlightEdges: figure?.edges
      ? Object.fromEntries(figure.edges.map((id) => [id, '#c8420f']))
      : undefined,
  })

type Loaded = { key: string; doc: GraphDocument } & (
  | { response: SolutionResponse }
  | { message: string }
)

const Offer = ({ locked }: { locked: string[] }) => {
  const signedIn = useAuth((s) => s.status === 'signedIn')
  const signingIn = useAuth((s) => s.status === 'signingIn')
  const signIn = useAuth((s) => s.signInWithGoogle)
  const { buying, error, confirming, buy } = usePro()
  return (
    <section className="gz-sol-offer" aria-label="Graphualize Pro">
      <h3>The rest of this solution is in Pro</h3>
      <ol start={3} className="gz-sol-locked">
        {locked.map((title, i) => (
          <li key={i}>{title}</li>
        ))}
      </ol>
      {confirming ? (
        <p role="status">Waiting for your payment to be confirmed…</p>
      ) : signedIn ? (
        <div className="gz-sol-plans">
          {PLANS.map((plan) => (
            <button
              key={plan.id}
              type="button"
              className={`gz-btn ${plan.id === 'semester' ? 'gz-btn-primary' : ''}`}
              disabled={buying !== null}
              onClick={() => void buy(plan.id)}
            >
              {buying === plan.id ? 'Opening payment…' : `${plan.name}, ${price(plan)}`}
            </button>
          ))}
        </div>
      ) : (
        <div className="gz-sol-plans">
          <button
            type="button"
            className="gz-btn gz-btn-primary"
            disabled={signingIn}
            onClick={() => void signIn()}
          >
            {signingIn ? 'Opening Google…' : 'Sign in to get Pro'}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="gz-sol-error">
          {error}
        </p>
      )}
      <p className="gz-sol-terms">
        {PLANS.map((plan) => `${plan.name}: ${price(plan)} for ${plan.length}`).join('. ')}. You pay once
        and it does not renew. Every solution, for any graph you draw, with a printable copy.{' '}
        <a href="/terms" target="_blank" rel="noreferrer">
          Terms
        </a>{' '}
        and{' '}
        <a href="/privacy" target="_blank" rel="noreferrer">
          privacy
        </a>
        .
      </p>
    </section>
  )
}

const Contents = () => {
  const doc = useEditor((s) => s.doc)
  const selected = useEditor((s) => s.selectedVertices[0])
  const name = useEditor((s) => s.name)
  const expiresAt = usePro((s) => s.expiresAt)
  const userId = useAuth((s) => s.profile?.id)
  const [topic, setTopic] = useState<TopicId>('bipartite')
  const [source, setSource] = useState<VertexId | undefined>(selected ?? doc.vertices[0]?.id)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)

  // What an answer belongs to. One for anything else is not shown.
  const key = [topic, topic === 'dijkstra' ? source : '', userId ?? '', expiresAt ?? '', attempt].join('|')
  useEffect(() => {
    let current = true
    void fetchSolution(topic, doc, source).then((reply) => {
      if (!current) return
      setLoaded(
        reply.ok ? { key, doc, response: reply.data } : { key, doc, message: reply.message },
      )
    })
    return () => {
      current = false
    }
  }, [key, topic, doc, source])

  const shown = loaded?.key === key && loaded.doc === doc ? loaded : null
  const graph = useMemo(() => new Graph(doc), [doc])
  const response = shown && 'response' in shown ? shown.response : null

  const print = () => {
    if (!response) return
    const { solution } = response
    printHtml(
      solutionHtml(
        `${name}: ${TOPICS.find((t) => t.id === topic)!.name}`,
        solution,
        figureSvg(graph),
        solution.steps.map((step) => (step.figure ? figureSvg(graph, step.figure) : null)),
      ),
    )
  }

  return (
    <div className="gz-sol">
      <div className="gz-sol-controls">
        <label>
          Question
          <select
            className="gz-input"
            value={topic}
            onChange={(event) => setTopic(event.target.value as TopicId)}
          >
            {TOPICS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {topic === 'dijkstra' && (
          <label>
            From
            <select className="gz-input" value={source} onChange={(event) => setSource(event.target.value)}>
              {doc.vertices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {response && response.locked.length === 0 && (
          <button type="button" className="gz-btn" onClick={print}>
            Print or save as PDF
          </button>
        )}
      </div>

      {!shown && <p role="status">Working it out…</p>}
      {shown && 'message' in shown && (
        <div role="alert" className="gz-sol-message">
          <p>{shown.message}</p>
          <button type="button" className="gz-btn" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {response && (
        <article aria-live="polite">
          <p className="gz-sol-question">{response.solution.question}</p>
          <p className="gz-sol-answer">{response.solution.answer}</p>
          <ol className="gz-sol-steps">
            {response.solution.steps.map((step, i) => (
              <li key={i}>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
                {step.table && (
                  <div className="gz-sol-table gz-scroll">
                    <table>
                      <thead>
                        <tr>
                          {step.table.head.map((cell, c) => (
                            <th key={c} scope="col">
                              {cell}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {step.table.rows.map((cells, r) => (
                          <tr key={r}>
                            {cells.map((cell, c) => (
                              <td key={c}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {step.figure && (
                  <div
                    className="gz-sol-figure"
                    aria-hidden="true"
                    // Written by toSvg, which escapes every label.
                    dangerouslySetInnerHTML={{ __html: figureSvg(graph, step.figure) }}
                  />
                )}
              </li>
            ))}
          </ol>
          {response.locked.length > 0 && <Offer locked={response.locked} />}
          {expiresAt && response.locked.length === 0 && (
            <p className="gz-sol-terms">Your Pro pass is on until {passDate(expiresAt)}.</p>
          )}
        </article>
      )}
    </div>
  )
}

/** Worked solutions for the graph on the canvas. Only in builds that offer Pro. */
export const SolutionsDialog = () => {
  const open = useUi((s) => s.dialog === 'solutions')
  const close = useUi((s) => s.closeDialog)
  if (!isProOffered()) return null
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Worked solutions"
      description="The full argument for your graph, step by step, as you would write it out."
      width="max-w-3xl"
    >
      <Contents />
    </Dialog>
  )
}
