/**
 * A small spring simulation, stepped one frame at a time.
 *
 * `forceLayout` in layout.ts solves a drawing once and returns it. This is
 * the same physics kept alive: every edge is a spring with a rest length,
 * every pair of points pushes apart, and the whole figure is drawn gently
 * towards an anchor so that separate pieces do not drift off. A caller owns
 * the loop (one `stepSprings` per animation frame) and may pin a body while
 * a hand is holding it.
 *
 * Nothing here knows about React, Cytoscape or the document.
 */

export interface SpringBody {
  x: number
  y: number
  vx: number
  vy: number
  /** Held in place (being dragged): it pushes and pulls but is not moved. */
  pinned?: boolean
}

export interface SpringWorld {
  bodies: SpringBody[]
  /** Index pairs into `bodies`. Loops and repeats are harmless. */
  edges: ReadonlyArray<readonly [number, number]>
}

export interface SpringOptions {
  /** The length an edge wants to be. */
  rest?: number
  /** How hard an edge pulls towards its rest length. */
  stiffness?: number
  /** How hard two points push apart. */
  repulsion?: number
  /** Pull towards the anchor, per unit of distance. */
  gravity?: number
  /** Fraction of velocity kept each step. */
  damping?: number
  /** The point the figure is drawn towards. */
  anchor?: { x: number; y: number }
  /** A cap on speed, so a tangle cannot fling a point off the screen. */
  maxSpeed?: number
}

/** Above this the pairwise push costs too much to run every frame. */
export const SPRING_BODY_LIMIT = 260

const DEFAULTS = {
  rest: 120,
  stiffness: 0.04,
  repulsion: 9000,
  gravity: 0.012,
  damping: 0.82,
  maxSpeed: 42,
}

/**
 * Advances the world by one step and returns the fastest speed any free
 * body reached, which the caller uses to decide when the figure has come to
 * rest.
 */
export const stepSprings = (world: SpringWorld, options: SpringOptions = {}): number => {
  const { bodies, edges } = world
  const n = bodies.length
  if (n === 0) return 0
  const rest = options.rest ?? DEFAULTS.rest
  const stiffness = options.stiffness ?? DEFAULTS.stiffness
  const repulsion = options.repulsion ?? DEFAULTS.repulsion
  const gravity = options.gravity ?? DEFAULTS.gravity
  const damping = options.damping ?? DEFAULTS.damping
  const maxSpeed = options.maxSpeed ?? DEFAULTS.maxSpeed

  const fx = new Float64Array(n)
  const fy = new Float64Array(n)

  for (let i = 0; i < n; i++) {
    const a = bodies[i]!
    for (let j = i + 1; j < n; j++) {
      const b = bodies[j]!
      let dx = a.x - b.x
      let dy = a.y - b.y
      let d2 = dx * dx + dy * dy
      if (d2 < 0.01) {
        // Two points on the same spot: part them along a direction fixed by
        // their indices, so the step stays deterministic.
        const angle = (i * 92821 + j * 68917) % 360
        dx = Math.cos((angle * Math.PI) / 180)
        dy = Math.sin((angle * Math.PI) / 180)
        d2 = 1
      }
      const d = Math.sqrt(d2)
      const push = repulsion / d2
      const ux = dx / d
      const uy = dy / d
      fx[i]! += ux * push
      fy[i]! += uy * push
      fx[j]! -= ux * push
      fy[j]! -= uy * push
    }
  }

  for (const [i, j] of edges) {
    if (i === j) continue
    const a = bodies[i]
    const b = bodies[j]
    if (!a || !b) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    const d = Math.sqrt(dx * dx + dy * dy) || 0.01
    const pull = stiffness * (d - rest)
    const ux = dx / d
    const uy = dy / d
    fx[i]! += ux * pull
    fy[i]! += uy * pull
    fx[j]! -= ux * pull
    fy[j]! -= uy * pull
  }

  if (options.anchor && gravity > 0) {
    for (let i = 0; i < n; i++) {
      const body = bodies[i]!
      fx[i]! += (options.anchor.x - body.x) * gravity
      fy[i]! += (options.anchor.y - body.y) * gravity
    }
  }

  let fastest = 0
  for (let i = 0; i < n; i++) {
    const body = bodies[i]!
    if (body.pinned) {
      body.vx = 0
      body.vy = 0
      continue
    }
    body.vx = (body.vx + fx[i]!) * damping
    body.vy = (body.vy + fy[i]!) * damping
    const speed = Math.sqrt(body.vx * body.vx + body.vy * body.vy)
    if (speed > maxSpeed) {
      body.vx = (body.vx / speed) * maxSpeed
      body.vy = (body.vy / speed) * maxSpeed
    }
    body.x += body.vx
    body.y += body.vy
    fastest = Math.max(fastest, Math.min(speed, maxSpeed))
  }
  return fastest
}

/** Runs the world until it is still, or for `limit` steps. Returns the steps taken. */
export const settleSprings = (
  world: SpringWorld,
  options: SpringOptions = {},
  limit = 600,
  stillness = 0.05,
): number => {
  for (let i = 0; i < limit; i++) {
    if (stepSprings(world, options) < stillness) return i + 1
  }
  return limit
}
