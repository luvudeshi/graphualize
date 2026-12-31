import { useDeferredValue, useEffect, useId, useMemo, useState, type CSSProperties } from 'react'
import { shareHash } from '../app/router'
import { Graph } from '../graph/model/graph'
import { recognize } from '../graph/properties/recognize'
import { encodeShareCode } from '../graph/serialization/link'
import { BrandMark } from '../home/BrandMark'
import { StageFigure } from '../home/StageFigure'
import { PageLinks } from './PageLinks'
import type { PageContent } from './content'
import { PAGE_LINKS } from './site'
import { readInput, solve } from './solve'
import '../home/home.css'
import './pages.css'

/** Example keys say "seven bridges", not the command behind it. */
const shown = (input: string) => (input.startsWith('example:') ? '' : input)

/**
 * The page's instrument: a line to type a graph on, the graph on the display,
 * and the answer beside it. On the pages about one graph there is no line to
 * type on, only the graph and its properties.
 */
const Instrument = ({ page }: { page: PageContent }) => {
  const [input, setInput] = useState(page.start)
  const [from, setFrom] = useState<string>()
  const fieldId = useId()
  const errorId = useId()
  const settled = useDeferredValue(input)

  const read = useMemo(() => readInput(settled, page.kind), [settled, page.kind])
  // A half-typed edge is not a mistake worth clearing the display for: the
  // last graph that could be read stays up until the next one can.
  const [last, setLast] = useState(read)
  if (read.ok && read !== last) setLast(read)
  const doc = read.ok ? read.doc : last.ok ? last.doc : null

  const graph = useMemo(() => (doc ? new Graph(doc) : null), [doc])
  const solution = useMemo(
    () => (graph && graph.order > 0 ? solve(page.kind, graph, from) : null),
    [graph, page.kind, from],
  )
  const known = useMemo(() => (graph ? recognize(graph) : null), [graph])

  // The way into the workbench carries this exact graph. The address in the
  // HTML is a plain one, so the link works before the script has run.
  const [href, setHref] = useState(
    page.command ? `/#/graph?g=${encodeURIComponent(page.command)}` : '/#/graph',
  )
  const name = known?.name ?? page.heading
  useEffect(() => {
    if (page.command || !doc) return
    let current = true
    void encodeShareCode({ name, doc }).then((code) => {
      if (current && code.ok) setHref(`/${shareHash(code.code)}`)
    })
    return () => {
      current = false
    }
  }, [doc, name, page.command])

  const sources = page.kind === 'dijkstra' && graph ? graph.labels(graph.vertexIds) : null
  const problem = read.ok ? null : read.reason

  return (
    <div className="gz-stage gz-page-stage">
      {page.tries && (
        <div className="gz-page-entry">
          <label htmlFor={fieldId} className="gz-page-label">
            {page.kind === 'matrix' ? 'Matrix' : 'Graph'}
          </label>
          {page.kind === 'matrix' ? (
            <textarea
              id={fieldId}
              className="gz-input gz-page-field"
              rows={5}
              spellCheck={false}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              aria-invalid={problem !== null}
              aria-describedby={problem ? errorId : undefined}
            />
          ) : (
            <input
              id={fieldId}
              className="gz-input gz-page-field"
              type="text"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              value={shown(input)}
              placeholder="A-B, B-C, C-A"
              onChange={(event) => setInput(event.target.value)}
              aria-invalid={problem !== null}
              aria-describedby={problem ? errorId : undefined}
            />
          )}
          <div className="gz-page-tries" role="group" aria-label="Examples">
            {page.tries.map((entry) => (
              <button
                key={entry.label}
                type="button"
                className="gz-unit-key gz-stage-key"
                aria-pressed={input === entry.input}
                onClick={() => {
                  setInput(entry.input)
                  setFrom(undefined)
                }}
              >
                <span className="gz-led" data-on={input === entry.input} aria-hidden="true" />
                <span>{entry.label}</span>
              </button>
            ))}
          </div>
          {sources && (
            <label className="gz-page-from">
              Start from
              <select
                className="gz-input"
                value={from && sources.includes(from) ? from : sources[0]}
                onChange={(event) => setFrom(event.target.value)}
              >
                {sources.map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </label>
          )}
          <p id={errorId} className="gz-page-problem" role="status">
            {problem}
          </p>
        </div>
      )}

      <div className="gz-lcd gz-stage-lcd">
        <div className="gz-stage-screen">
          {graph && (
            <StageFigure
              // A new figure for a new graph, so its vertices do not inherit
              // the places of the last one's.
              key={graph.displayKey()}
              graph={graph}
              labelled
              classes={solution?.classes}
              marked={solution?.marked}
            />
          )}
          <p className="gz-stage-hint" aria-hidden="true">
            drag a vertex
          </p>
        </div>
        {solution && (
          <div className="gz-stage-read" aria-live="polite">
            <p className="gz-stage-name">
              <span>{solution.answer || known?.name || page.heading}</span>
              {!solution.answer && known?.symbol && (
                <span className="gz-stage-symbol">{known.symbol}</span>
              )}
            </p>
            {solution.reason && <p className="gz-page-reason">{solution.reason}</p>}
            <dl className="gz-stage-rows">
              {solution.rows.map((row, i) => (
                <div
                  key={row.label}
                  className="gz-stage-row"
                  style={{ '--gz-i': i } as CSSProperties}
                >
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>

      <div className="gz-page-foot">
        <a href={href} className="gz-stage-open">
          Open in the workbench
        </a>
        <p>Edit the graph, see every other property, and step through algorithms on it.</p>
      </div>
    </div>
  )
}

/** One page with its own address: what it works out, then what that means. */
export const SearchPage = ({ page }: { page: PageContent }) => (
  <div className="gz-home gz-page">
    <header className="gz-home-head sticky top-0 z-30">
      <div className="gz-home-wrap gz-home-head-row">
        <a href="/" className="gz-home-brand">
          <BrandMark />
          <span>Graphualize</span>
        </a>
        <a href="/#/graph" className="gz-home-open ml-auto">
          Open the workbench
        </a>
      </div>
    </header>

    <main className="gz-home-wrap gz-page-main">
      <h1 className="gz-page-title">{page.heading}</h1>
      <p className="gz-home-lede gz-page-lede">{page.lede}</p>

      <Instrument page={page} />

      <article className="gz-page-text">
        {page.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs.map((text) => (
              <p key={text}>{text}</p>
            ))}
            {section.list && (
              <ul>
                {section.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </article>

      <nav aria-labelledby="page-related" className="gz-page-related">
        <h2 id="page-related">Related</h2>
        <PageLinks pages={page.related.map((slug) => PAGE_LINKS.find((p) => p.slug === slug)!)} />
      </nav>
    </main>

    <footer className="gz-home-colophon">
      <div className="gz-home-wrap">
        <BrandMark size={22} />
        <p className="gz-home-colophon-name">Graphualize</p>
        <p className="gz-home-colophon-small">
          <a href="/">A free graph theory workbench that runs in your browser</a>
        </p>
      </div>
    </footer>
  </div>
)
