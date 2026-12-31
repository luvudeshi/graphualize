import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { openEditor } from '../app/router'
import { generate } from '../graph/generators'
import { parseGraphCommand } from '../graph/generators/commands'
import { Graph } from '../graph/model/graph'
import type { GraphDocument } from '../graph/model/types'
import { recognize } from '../graph/properties/recognize'
import { chromaticNumber } from '../graph/properties/coloring'
import { girth } from '../graph/properties/cycles'
import { analyzeDistances } from '../graph/properties/distance'
import { analyzeBipartite } from '../graph/properties/structure'
import { analyzePlanarity } from '../graph/properties/planarity'
import { StageFigure } from './StageFigure'
import './stage.css'

/**
 * The graphs the stage can show, each lettered the way a mathematician would
 * write it. The key is named by the command itself, so what is read out is
 * what the workbench receives.
 */
const STAGE_GRAPHS: { command: string; label: ReactNode; fallback: string; random?: boolean }[] = [
  { command: 'Petersen', label: 'Petersen', fallback: 'Petersen graph' },
  { command: 'K5', label: <>K<sub>5</sub></>, fallback: 'Complete graph' },
  { command: 'K3,3', label: <>K<sub>3,3</sub></>, fallback: 'Complete bipartite graph' },
  { command: 'C8', label: <>C<sub>8</sub></>, fallback: 'Cycle' },
  { command: 'Q4', label: <>Q<sub>4</sub></>, fallback: 'Hypercube' },
  { command: 'W7', label: <>W<sub>7</sub></>, fallback: 'Wheel' },
  { command: 'tree(12)', label: 'tree(12)', fallback: 'Random tree', random: true },
  { command: 'G(20,0.2)', label: 'G(20, 0.2)', fallback: 'Random graph', random: true },
]

/** The first random graph is the same on every visit; each press after that rolls another. */
const FIRST_SEED = 20

/** The dial has one detent for each key. */
const DETENT_START = -140
const DETENT_STEP = 40
const detent = (position: number) => DETENT_START + position * DETENT_STEP

const build = (command: string, seed: number): GraphDocument | null => {
  const parsed = parseGraphCommand(command)
  if (!parsed) return null
  try {
    return generate(parsed.generatorId, parsed.params, { seed })
  } catch {
    return null
  }
}

interface Reading {
  name: string
  symbol?: string
  rows: { label: string; value: string }[]
}

/** What the display says about the graph on it, from the same code the workbench runs. */
const read = (graph: Graph, fallback: string): Reading => {
  const known = recognize(graph)
  const chromatic = chromaticNumber(graph).value
  const colours = !chromatic
    ? 'not computed'
    : chromatic.lower === chromatic.upper
      ? String(chromatic.upper)
      : `${chromatic.lower} to ${chromatic.upper}`
  const shortest = girth(graph).value
  const distances = analyzeDistances(graph, { useWeights: false })
  const planar = analyzePlanarity(graph).planar
  const yes = (value: boolean | null) => (value === null ? 'not computed' : value ? 'yes' : 'no')
  return {
    name: known?.name ?? fallback,
    symbol: known?.symbol,
    rows: [
      { label: 'vertices', value: String(graph.order) },
      { label: 'edges', value: String(graph.size) },
      { label: 'chromatic number', value: colours },
      { label: 'girth', value: Number.isFinite(shortest) ? String(shortest) : 'no cycle' },
      {
        label: 'diameter',
        value: Number.isFinite(distances.diameter) ? String(distances.diameter) : 'not connected',
      },
      { label: 'bipartite', value: yes(analyzeBipartite(graph).isBipartite) },
      { label: 'planar', value: yes(planar) },
    ],
  }
}

/**
 * The hero's instrument: a wide display with a graph alive on it, the
 * readings the workbench would give for that graph beside it, and a deck of
 * keys that put another graph on the display. One key opens whatever is
 * showing in the workbench.
 *
 * The figure is decoration and hidden from assistive technology; the name
 * and the readings beside it are real text, and each key carries its own
 * name.
 */
export const HeroStage = () => {
  const [at, setAt] = useState(0)
  const [roll, setRoll] = useState(0)
  const entry = STAGE_GRAPHS[at]!

  const graph = useMemo(() => {
    const doc = build(entry.command, FIRST_SEED + roll)
    return doc ? new Graph(doc) : null
  }, [entry, roll])
  const reading = useMemo(() => (graph ? read(graph, entry.fallback) : null), [graph, entry])

  const show = (index: number) => {
    // Pressing the key of a random graph that is already showing rolls another.
    if (index === at && STAGE_GRAPHS[index]!.random) setRoll((n) => n + 1)
    setAt(index)
  }

  return (
    <div className="gz-stage">
      <div className="gz-lcd gz-stage-lcd">
        <div className="gz-stage-screen">
          {graph && <StageFigure graph={graph} key={`${at}:${roll}`} />}
          <p className="gz-stage-hint" aria-hidden="true">
            drag a vertex
          </p>
        </div>
        {reading && (
          <div className="gz-stage-read" aria-live="polite" key={`${at}:${roll}`}>
            <p className="gz-stage-name">
              <span>{reading.name}</span>
              {reading.symbol && <span className="gz-stage-symbol">{reading.symbol}</span>}
            </p>
            <dl className="gz-stage-rows">
              {reading.rows.map((row, i) => (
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

      <div className="gz-stage-deck">
        <button
          type="button"
          className="gz-unit-dial"
          onClick={() => show((at + 1) % STAGE_GRAPHS.length)}
          aria-label="Show the next graph"
        >
          <svg viewBox="0 0 72 72" className="gz-unit-dial-ticks" aria-hidden="true">
            {STAGE_GRAPHS.map((item, i) => (
              <line
                key={item.command}
                x1="36"
                y1="3"
                x2="36"
                y2="7.5"
                transform={`rotate(${detent(i)} 36 36)`}
                data-on={i === at || undefined}
              />
            ))}
          </svg>
          <span className="gz-unit-dial-cap">
            <span
              className="gz-unit-dial-mark"
              style={{ '--gz-turn': `${detent(at)}deg` } as CSSProperties}
            />
          </span>
        </button>

        <div className="gz-stage-keys" role="group" aria-label="Graphs to show">
          {STAGE_GRAPHS.map(({ command, label }, index) => (
            <button
              key={command}
              type="button"
              aria-label={command}
              aria-pressed={index === at}
              onClick={() => show(index)}
              className="gz-unit-key gz-stage-key"
            >
              <span className="gz-led" data-on={index === at} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="gz-stage-open"
          onClick={() => openEditor(entry.command)}
          aria-label={`Open ${entry.command} in the workbench`}
        >
          Open in the workbench
        </button>
      </div>
    </div>
  )
}
