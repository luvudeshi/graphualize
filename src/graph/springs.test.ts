import { describe, expect, it } from 'vitest'
import { settleSprings, stepSprings, type SpringWorld } from './springs'

const body = (x: number, y: number, pinned = false) => ({ x, y, vx: 0, vy: 0, pinned })
const gap = (w: SpringWorld, i: number, j: number) =>
  Math.hypot(w.bodies[i]!.x - w.bodies[j]!.x, w.bodies[i]!.y - w.bodies[j]!.y)

describe('stepSprings', () => {
  it('draws a stretched edge in and pushes a squashed one out', () => {
    const far: SpringWorld = { bodies: [body(0, 0), body(600, 0)], edges: [[0, 1]] }
    stepSprings(far)
    expect(gap(far, 0, 1)).toBeLessThan(600)
    const near: SpringWorld = { bodies: [body(0, 0), body(10, 0)], edges: [[0, 1]] }
    stepSprings(near)
    expect(gap(near, 0, 1)).toBeGreaterThan(10)
  })

  it('comes to rest', () => {
    const world: SpringWorld = {
      bodies: [body(0, 0), body(30, 5), body(-20, 40), body(60, 60)],
      edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
    }
    const steps = settleSprings(world, { anchor: { x: 0, y: 0 } })
    expect(steps).toBeLessThan(600)
    expect(stepSprings(world, { anchor: { x: 0, y: 0 } })).toBeLessThan(0.05)
    // A square of springs settles with its sides near the rest length.
    expect(gap(world, 0, 1)).toBeGreaterThan(80)
    expect(gap(world, 0, 1)).toBeLessThan(180)
  })

  it('never moves a pinned body', () => {
    const world: SpringWorld = { bodies: [body(0, 0, true), body(400, 0)], edges: [[0, 1]] }
    for (let i = 0; i < 50; i++) stepSprings(world)
    expect([world.bodies[0]!.x, world.bodies[0]!.y]).toEqual([0, 0])
    expect(world.bodies[1]!.x).toBeLessThan(400)
  })

  it('parts two bodies on the same spot without producing NaN', () => {
    const world: SpringWorld = { bodies: [body(5, 5), body(5, 5)], edges: [] }
    stepSprings(world)
    expect(Number.isFinite(world.bodies[0]!.x)).toBe(true)
    expect(gap(world, 0, 1)).toBeGreaterThan(0)
  })

  it('caps speed', () => {
    const world: SpringWorld = { bodies: [body(0, 0), body(0.5, 0)], edges: [] }
    expect(stepSprings(world, { maxSpeed: 10 })).toBeLessThanOrEqual(10)
  })

  it('does nothing to an empty world', () => {
    expect(stepSprings({ bodies: [], edges: [] })).toBe(0)
  })
})
