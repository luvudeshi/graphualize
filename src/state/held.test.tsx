import { beforeEach, describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { ConfirmLeave } from '../components/ConfirmLeave'
import { dropHeldDrawing, holdDrawing, isDrawingHeld, restoreHeldDrawing } from './held'
import { useEditor } from './store'

const state = () => useEditor.getState()
const KEY = 'graphualize:held:v1'

/** A page load: the editor starts empty, and only storage is left. */
const reload = () => {
  const raw = window.sessionStorage.getItem(KEY)
  state().newDocument()
  dropHeldDrawing()
  if (raw) window.sessionStorage.setItem(KEY, raw)
}

beforeEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
  dropHeldDrawing()
  state().newDocument()
})

const draw = () => {
  const a = state().addVertexAt(10, 20)
  const b = state().addVertexAt(30, 40)
  state().addEdge(a, b)
  state().setName('Mine')
}

describe('keeping the drawing through signing in', () => {
  it('puts it back exactly, still unsaved, and only once', () => {
    draw()
    const { doc, docId } = state()
    holdDrawing()
    reload()
    expect(state().doc.vertices).toHaveLength(0)
    expect(restoreHeldDrawing()).toBe(true)
    expect(state().doc).toEqual(doc)
    expect(state()).toMatchObject({ docId, name: 'Mine', namedByUser: true, dirty: true })
    expect(state().graph.size).toBe(1)
    expect(window.sessionStorage.getItem(KEY)).toBeNull()
    expect(restoreHeldDrawing()).toBe(false)
  })

  it('still knows which saved graph it is, so saving does not make a second', async () => {
    draw()
    await state().saveCurrent()
    const { savedId } = state()
    state().addVertexAt(50, 60)
    holdDrawing()
    reload()
    restoreHeldDrawing()
    expect(state()).toMatchObject({ savedId, savedWhere: 'local', dirty: true })
    await state().saveCurrent()
    expect(state().savedId).toBe(savedId)
    expect(state().dirty).toBe(false)
  })

  it('gives new vertices ids the restored ones do not use', () => {
    draw()
    holdDrawing()
    reload()
    restoreHeldDrawing()
    state().addVertexAt(1, 1)
    expect(new Set(state().doc.vertices.map((v) => v.id)).size).toBe(3)
  })

  it('keeps nothing for an empty canvas, and ignores a damaged copy', () => {
    holdDrawing()
    expect(window.sessionStorage.getItem(KEY)).toBeNull()
    for (const bad of ['{', 'null', '[]', '{"graph":{}}']) {
      window.sessionStorage.setItem(KEY, bad)
      expect(restoreHeldDrawing()).toBe(false)
    }
  })

  it('does not ask "Leave site?" once it is set aside, but does after another change', () => {
    draw()
    render(<ConfirmLeave />)
    const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(asks()).toBe(true)
    holdDrawing()
    expect(isDrawingHeld()).toBe(true)
    expect(asks()).toBe(false)
    state().setName('Renamed while leaving')
    expect(asks()).toBe(true)
  })
})
