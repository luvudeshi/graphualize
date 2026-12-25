import { useEffect, useRef, type RefObject } from 'react'
import type { Core } from 'cytoscape'
import { useEditor } from '../state/store'
import { SPRING_BODY_LIMIT, stepSprings, type SpringBody } from '../graph/springs'

/** Frames of stillness before the figure is taken to have settled. */
const STILL_FRAMES = 16
/** Below this many pixels a frame the figure counts as still. */
const STILL_SPEED = 0.3
/** Below this it has found its shape, and the camera can frame it. */
const SHAPED_SPEED = 1.4
/** How often the moving figure is written back to the document. */
const COMMIT_EVERY_MS = 250

/**
 * Live springs: while switched on, every edge of the figure on screen is a
 * spring and every pair of vertices pushes apart, so dragging one vertex
 * pulls its neighbours along and the rest make room.
 *
 * The simulation reads the canvas, not the document: whatever Cytoscape
 * shows (a drag in progress, a layout that just landed) is where each body
 * starts the next frame. Positions go back to the document a few times a
 * second as one coalesced "Springs" step, so undo takes back the whole
 * settling at once. It sleeps when nothing is moving and wakes on a grab or
 * a change to the figure.
 *
 * The returned ref is true while the simulation is awake, so the document
 * sync can tell its own slightly stale positions from a real move made
 * elsewhere.
 */
export const useSprings = (cy: Core | null, enabled: boolean): RefObject<boolean> => {
  const live = useRef(false)
  useEffect(() => {
    if (!cy || !enabled) return
    const bodies = new Map<string, SpringBody>()
    let frame = 0
    let still = 0
    let calm = 0
    let lastCommit = 0
    let moved = false
    // The camera follows once the figure has found its new shape: when the
    // springs are switched on, and when a different graph arrives under them.
    // Not after a drag, which leaves the view where the user put it.
    let reframe = true
    let count = -1

    const commit = () => {
      if (!moved) return
      moved = false
      const positions: Record<string, { x: number; y: number }> = {}
      cy.nodes().forEach((n) => {
        const p = n.position()
        positions[n.id()] = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }
      })
      useEditor.getState().commitPositions(positions, 'Springs', true)
    }

    const frameIt = () => {
      if (reframe && cy.nodes().length > 0) useEditor.getState().requestView('fit')
      reframe = false
    }

    const sleep = () => {
      live.current = false
      frame = 0
      commit()
      frameIt()
    }

    const tick = (time: number) => {
      const nodes = cy.nodes()
      if (nodes.length === 0 || nodes.length > SPRING_BODY_LIMIT) return sleep()

      const held = cy.nodes(':grabbed').nonempty()
      if (count >= 0 && Math.abs(nodes.length - count) > 2) reframe = true
      if (held) reframe = false
      count = nodes.length
      const index = new Map<string, number>()
      const list: SpringBody[] = []
      let cx = 0
      let cy0 = 0
      nodes.forEach((n, i) => {
        const p = n.position()
        let body = bodies.get(n.id())
        if (!body) {
          body = { x: p.x, y: p.y, vx: 0, vy: 0 }
          bodies.set(n.id(), body)
        }
        body.x = p.x
        body.y = p.y
        // A drag moves the whole selection with the vertex in hand.
        body.pinned = n.grabbed() || (held && n.selected())
        index.set(n.id(), i)
        list.push(body)
        cx += p.x
        cy0 += p.y
      })
      if (bodies.size > list.length) {
        for (const id of bodies.keys()) if (!index.has(id)) bodies.delete(id)
      }
      const edges: [number, number][] = []
      cy.edges().forEach((e) => {
        const a = index.get(e.source().id())
        const b = index.get(e.target().id())
        if (a !== undefined && b !== undefined) edges.push([a, b])
      })

      // Drawn towards its own middle: pieces stay together, nothing drifts.
      const speed = stepSprings(
        { bodies: list, edges },
        { anchor: { x: cx / list.length, y: cy0 / list.length } },
      )
      cy.batch(() => {
        nodes.forEach((n, i) => {
          const body = list[i]!
          if (!body.pinned) n.position({ x: body.x, y: body.y })
        })
      })
      if (speed > 0.02) moved = true

      calm = speed < SHAPED_SPEED && !held ? calm + 1 : 0
      if (calm >= 8) frameIt()
      still = speed < STILL_SPEED && !held ? still + 1 : 0
      if (still >= STILL_FRAMES) return sleep()
      if (time - lastCommit > COMMIT_EVERY_MS && !held) {
        lastCommit = time
        commit()
      }
      frame = window.requestAnimationFrame(tick)
    }

    const wake = () => {
      still = 0
      if (frame) return
      live.current = true
      frame = window.requestAnimationFrame(tick)
    }

    cy.on('grab drag add remove', wake)
    wake()
    return () => {
      cy.off('grab drag add remove', wake)
      if (frame) window.cancelAnimationFrame(frame)
      frame = 0
      live.current = false
      commit()
    }
  }, [cy, enabled])
  return live
}
