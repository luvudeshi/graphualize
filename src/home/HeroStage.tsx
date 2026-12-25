import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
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
import { settleSprings, stepSprings, type SpringBody, type SpringOptions } from '../graph/springs'
import { canvasTheme, heatFill } from '../canvas/theme'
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

const NIGHT = canvasTheme(true)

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

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Frames of stillness before the loop stops. */
const STILL_FRAMES = 30

/**
 * The graph on the display, held in shape by springs. A vertex can be picked
 * up and thrown about; resting on one lights its edges. React draws the
 * elements once per graph and the loop moves them directly, so nothing is
 * re-rendered while the figure is in motion.
 */
const StageFigure = ({ graph }: { graph: Graph }) => {
  const svgRef = useRef<SVGSVGElement>(null)
  const nodeRefs = useRef<(SVGGElement | null)[]>([])
  const edgeRefs = useRef<(SVGLineElement | null)[]>([])
  const world = useRef<{
    bodies: SpringBody[]
    edges: [number, number][]
    wake: () => void
    size: { w: number; h: number }
  } | null>(null)
  const drag = useRef<{ index: number; dx: number; dy: number } | null>(null)
  const [hot, setHot] = useState<number | null>(null)

  const ids = useMemo(() => graph.vertexIds, [graph])
  const edges = useMemo(() => {
    const index = new Map(graph.vertexIds.map((id, i) => [id, i] as const))
    return graph.edges.map((e) => [index.get(e.source)!, index.get(e.target)!] as [number, number])
  }, [graph])

  // Coloured by degree on the night scale, as the workbench's degree lens
  // would; a regular graph is the signal colour throughout.
  const fills = useMemo(() => {
    const degrees = ids.map((id) => graph.degree(id))
    const least = Math.min(...degrees)
    const most = Math.max(...degrees)
    return degrees.map((d) => heatFill(NIGHT, most > least ? (d - least) / (most - least) : 0.67).fill)
  }, [graph, ids])

  useLayoutEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const measure = () => {
      const box = svg.getBoundingClientRect()
      return { w: box.width || 640, h: box.height || 360 }
    }
    const size = measure()
    const n = ids.length

    // The figure starts folded up at the centre, turned the way its drawing
    // is, and springs open from there.
    const doc = graph.vertices
    const mx = doc.reduce((sum, v) => sum + v.x, 0) / Math.max(1, n)
    const my = doc.reduce((sum, v) => sum + v.y, 0) / Math.max(1, n)
    const bodies: SpringBody[] = doc.map((v) => ({
      x: size.w / 2 + (v.x - mx) * 0.12,
      y: size.h / 2 + (v.y - my) * 0.12,
      vx: 0,
      vy: 0,
    }))

    const options = (): SpringOptions => {
      const base = Math.min(size.w, size.h * 1.5)
      const rest = Math.min(150, Math.max(36, base / (1.3 * Math.sqrt(n) + 1.1)))
      return {
        rest,
        repulsion: 0.62 * rest * rest,
        stiffness: 0.05,
        gravity: 0.022,
        damping: 0.84,
        maxSpeed: 30,
        anchor: { x: size.w / 2, y: size.h / 2 },
      }
    }

    const margin = 18
    const contain = () => {
      for (const body of bodies) {
        const x = Math.min(size.w - margin, Math.max(margin, body.x))
        const y = Math.min(size.h - margin, Math.max(margin, body.y))
        if (x !== body.x) body.vx = 0
        if (y !== body.y) body.vy = 0
        body.x = x
        body.y = y
      }
    }

    const paint = () => {
      edges.forEach(([a, b], i) => {
        const line = edgeRefs.current[i]
        if (!line) return
        line.setAttribute('x1', bodies[a]!.x.toFixed(1))
        line.setAttribute('y1', bodies[a]!.y.toFixed(1))
        line.setAttribute('x2', bodies[b]!.x.toFixed(1))
        line.setAttribute('y2', bodies[b]!.y.toFixed(1))
      })
      bodies.forEach((body, i) => {
        nodeRefs.current[i]?.setAttribute(
          'transform',
          `translate(${body.x.toFixed(1)} ${body.y.toFixed(1)})`,
        )
      })
    }

    let frame = 0
    let still = 0
    const tick = () => {
      frame = 0
      const speed = stepSprings({ bodies, edges }, options())
      contain()
      paint()
      still = speed < 0.06 && !drag.current ? still + 1 : 0
      if (still < STILL_FRAMES) frame = window.requestAnimationFrame(tick)
    }
    const wake = () => {
      still = 0
      if (!frame) frame = window.requestAnimationFrame(tick)
    }

    world.current = { bodies, edges, wake, size }

    if (prefersReducedMotion()) {
      // No unfolding: the figure is simply there, already at rest.
      settleSprings({ bodies, edges }, options(), 500)
      contain()
      paint()
    } else {
      paint()
      wake()
    }

    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            const next = measure()
            if (Math.abs(next.w - size.w) < 1 && Math.abs(next.h - size.h) < 1) return
            size.w = next.w
            size.h = next.h
            wake()
          })
    observer?.observe(svg)

    return () => {
      observer?.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
      world.current = null
      drag.current = null
    }
  }, [graph, ids, edges])

  const place = (event: ReactPointerEvent) => {
    const svg = svgRef.current
    const held = drag.current
    const stage = world.current
    if (!svg || !held || !stage) return
    const box = svg.getBoundingClientRect()
    const body = stage.bodies[held.index]
    if (!body) return
    body.x = Math.min(box.width - 10, Math.max(10, event.clientX - box.left - held.dx))
    body.y = Math.min(box.height - 10, Math.max(10, event.clientY - box.top - held.dy))
    stage.wake()
  }

  const release = () => {
    const stage = world.current
    const held = drag.current
    if (stage && held && stage.bodies[held.index]) stage.bodies[held.index]!.pinned = false
    drag.current = null
    setHot(null)
    stage?.wake()
  }

  const near = useMemo(() => {
    if (hot === null) return null
    const set = new Set<number>()
    for (const [a, b] of edges) {
      if (a === hot) set.add(b)
      if (b === hot) set.add(a)
    }
    return set
  }, [hot, edges])

  const radius = ids.length > 14 ? 8 : 11

  return (
    <svg
      ref={svgRef}
      className="gz-stage-figure"
      data-lit={hot !== null || undefined}
      aria-hidden="true"
      onPointerMove={place}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <g>
        {edges.map(([a, b], i) => (
          <line
            key={graph.edges[i]!.id}
            ref={(el) => {
              edgeRefs.current[i] = el
            }}
            className="gz-stage-edge"
            data-hot={hot !== null && (a === hot || b === hot) ? true : undefined}
          />
        ))}
      </g>
      <g>
        {ids.map((id, i) => (
          <g
            key={id}
            ref={(el) => {
              nodeRefs.current[i] = el
            }}
            className="gz-stage-node"
            data-hot={hot === i || undefined}
            data-near={near?.has(i) || undefined}
            style={{ '--gz-fill': fills[i] } as CSSProperties}
            onPointerDown={(event) => {
              const stage = world.current
              const svg = svgRef.current
              if (!stage || !svg) return
              const box = svg.getBoundingClientRect()
              const body = stage.bodies[i]!
              body.pinned = true
              drag.current = {
                index: i,
                dx: event.clientX - box.left - body.x,
                dy: event.clientY - box.top - body.y,
              }
              svg.setPointerCapture?.(event.pointerId)
              setHot(i)
              stage.wake()
            }}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse' && !drag.current) setHot(i)
            }}
            onPointerLeave={() => {
              if (!drag.current) setHot(null)
            }}
          >
            <circle r={radius * 2.6} className="gz-stage-glow" />
            <circle r={radius} className="gz-stage-dot" />
          </g>
        ))}
      </g>
    </svg>
  )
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
