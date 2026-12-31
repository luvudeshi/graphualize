import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { Graph } from '../graph/model/graph'
import type { EdgeId, VertexId } from '../graph/model/types'
import { settleSprings, stepSprings, type SpringBody, type SpringOptions } from '../graph/springs'
import { canvasTheme, heatFill } from '../canvas/theme'
import { prefersReducedMotion } from '../utils/platform'
import './stage.css'

const NIGHT = canvasTheme(true)

interface Point {
  x: number
  y: number
}

/**
 * How far each edge bows to one side, in pixels. A lone edge is straight;
 * parallel edges fan out so each can be seen. A pair is always measured from
 * its lower-numbered end, so two opposite arcs bow apart rather than together.
 */
const bendsOf = (edges: readonly (readonly [number, number])[]): number[] => {
  const groups = new Map<string, number[]>()
  edges.forEach(([a, b], i) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`
    groups.set(key, [...(groups.get(key) ?? []), i])
  })
  const bends = edges.map(() => 0)
  for (const group of groups.values()) {
    group.forEach((edge, k) => {
      const [a, b] = edges[edge]!
      const side = (k - (group.length - 1) / 2) * 44
      bends[edge] = a <= b ? side : -side
    })
  }
  return bends
}

/** The control point of an edge's curve. */
const bow = (from: Point, to: Point, bend: number): Point => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  return {
    x: (from.x + to.x) / 2 - (dy / length) * bend,
    y: (from.y + to.y) / 2 + (dx / length) * bend,
  }
}

const edgePath = (from: Point, to: Point, bend: number, radius: number): string => {
  if (from === to) {
    // A loop, standing on its vertex.
    const r = radius * 2.6
    return `M${from.x.toFixed(1)} ${from.y.toFixed(1)}c${-r} ${-r * 1.5} ${r} ${-r * 1.5} 0 0`
  }
  const via = bow(from, to, bend)
  // Drawn to the rim of the far vertex, so an arrowhead is not buried in it.
  const dx = to.x - via.x
  const dy = to.y - via.y
  const length = Math.hypot(dx, dy) || 1
  const reach = Math.max(0, length - radius - 1) / length
  const x = via.x + dx * reach
  const y = via.y + dy * reach
  return `M${from.x.toFixed(1)} ${from.y.toFixed(1)}Q${via.x.toFixed(1)} ${via.y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`
}

const edgeMiddle = (from: Point, to: Point, bend: number, radius: number): string => {
  if (from === to) return `${from.x.toFixed(1)} ${(from.y - radius * 3.2).toFixed(1)}`
  const via = bow(from, to, bend)
  const x = (from.x + 2 * via.x + to.x) / 4
  const y = (from.y + 2 * via.y + to.y) / 4
  return `${x.toFixed(1)} ${y.toFixed(1)}`
}

/** Frames of stillness before the loop stops. */
const STILL_FRAMES = 30

/**
 * The graph on the display, held in shape by springs. A vertex can be picked
 * up and thrown about; resting on one lights its edges. React draws the
 * elements once per graph and the loop moves them directly, so nothing is
 * re-rendered while the figure is in motion.
 */
export const StageFigure = ({
  graph,
  labelled = false,
  classes,
  marked,
}: {
  graph: Graph
  /** Letter the vertices, and print the weights of a weighted graph. */
  labelled?: boolean
  /** A palette index for each vertex, in place of the colouring by degree. */
  classes?: Readonly<Record<VertexId, number>>
  /** Edges to pick out in the signal colour: a walk, a cycle, a path tree. */
  marked?: ReadonlySet<EdgeId>
}) => {
  const arrowId = useId()
  const svgRef = useRef<SVGSVGElement>(null)
  const nodeRefs = useRef<(SVGGElement | null)[]>([])
  const edgeRefs = useRef<(SVGPathElement | null)[]>([])
  const weightRefs = useRef<(SVGTextElement | null)[]>([])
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
    if (classes) {
      return ids.map((id) => {
        const at = (classes[id] ?? 0) % NIGHT.palette.length
        return { fill: NIGHT.palette[at]!, ink: NIGHT.paletteInk[at]! }
      })
    }
    const degrees = ids.map((id) => graph.degree(id))
    const least = Math.min(...degrees)
    const most = Math.max(...degrees)
    return degrees.map((d) => heatFill(NIGHT, most > least ? (d - least) / (most - least) : 0.67))
  }, [graph, ids, classes])

  const bends = useMemo(() => bendsOf(edges), [edges])
  const radius = labelled ? (ids.length > 14 ? 10 : 13) : ids.length > 14 ? 8 : 11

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
        const from = bodies[a]!
        const to = bodies[b]!
        edgeRefs.current[i]?.setAttribute('d', edgePath(from, to, bends[i]!, radius))
        const mid = edgeMiddle(from, to, bends[i]!, radius)
        weightRefs.current[i]?.setAttribute('transform', `translate(${mid})`)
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
  }, [graph, ids, edges, bends, radius])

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
      {graph.directed && (
        <defs>
          <marker
            id={arrowId}
            viewBox="0 0 10 10"
            refX={9}
            refY={5}
            markerWidth={9}
            markerHeight={9}
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M0 1L10 5L0 9Z" className="gz-stage-arrow" />
          </marker>
        </defs>
      )}
      <g>
        {edges.map(([a, b], i) => (
          <path
            key={graph.edges[i]!.id}
            ref={(el) => {
              edgeRefs.current[i] = el
            }}
            className="gz-stage-edge"
            data-marked={marked?.has(graph.edges[i]!.id) || undefined}
            markerEnd={graph.directed ? `url(#${arrowId})` : undefined}
            data-hot={hot !== null && (a === hot || b === hot) ? true : undefined}
          />
        ))}
      </g>
      {labelled && graph.weighted && (
        <g>
          {graph.edges.map((edge, i) => (
            <text
              key={edge.id}
              ref={(el) => {
                weightRefs.current[i] = el
              }}
              className="gz-stage-weight"
              textAnchor="middle"
              dy="0.35em"
            >
              {graph.weight(edge.id)}
            </text>
          ))}
        </g>
      )}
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
            style={{ '--gz-fill': fills[i]!.fill, '--gz-fill-ink': fills[i]!.ink } as CSSProperties}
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
            {labelled && (
              // A name too long for its dot is set under it instead.
              <text
                className="gz-stage-label"
                data-under={graph.label(id).length > 2 || undefined}
                textAnchor="middle"
                y={graph.label(id).length > 2 ? radius + 11 : 0}
                dy="0.35em"
              >
                {graph.label(id)}
              </text>
            )}
          </g>
        ))}
      </g>
    </svg>
  )
}
