/**
 * Keeps the working graph through signing in.
 *
 * Nothing is autosaved, and signing in leaves the page, so a graph drawn first
 * and then signed in for would be gone on return: exactly when its author had
 * decided it was worth keeping. It is set aside just before leaving and put
 * back once on return, still unsaved if it was unsaved.
 *
 * sessionStorage, not localStorage: the copy belongs to this tab and this trip,
 * and must never turn up in another tab or on another day's visit.
 */
import { absorbIds } from '../graph/model/ids'
import { Graph } from '../graph/model/graph'
import type { GraphDocument } from '../graph/model/types'
import { readSession } from './documents'
import { useEditor } from './store'

const HELD_KEY = 'graphualize:held:v1'

/** What was set aside, so a change made after that still counts as unsaved. */
let held: { doc: GraphDocument; name: string } | null = null

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Sets the working graph aside. Does nothing when there is none. */
export const holdDrawing = (): void => {
  dropHeldDrawing()
  const state = useEditor.getState()
  if (state.doc.vertices.length === 0) return
  try {
    window.sessionStorage.setItem(
      HELD_KEY,
      JSON.stringify({
        id: state.docId,
        name: state.name,
        namedByUser: state.namedByUser,
        graph: state.doc,
        savedId: state.savedWhere === 'local' ? state.savedId : null,
        localStamp: state.localStamp,
        cloudOrigin: state.cloudOrigin,
        dirty: state.dirty,
      }),
    )
    held = { doc: state.doc, name: state.name }
  } catch {
    /* No room, or no storage: the browser's own "Leave site?" still asks. */
  }
}

/** Forgets what was set aside, when the page was not left after all. */
export const dropHeldDrawing = (): void => {
  held = null
  try {
    window.sessionStorage.removeItem(HELD_KEY)
  } catch {
    /* Nothing could have been kept either. */
  }
}

/** True while leaving loses nothing, because what is on screen is set aside. */
export const isDrawingHeld = (): boolean => {
  const { doc, name } = useEditor.getState()
  return held !== null && held.doc === doc && held.name === name
}

/**
 * Puts the graph back, once. Runs before the app renders and before the session
 * is read, so a graph saved in this browser is followed into the account like
 * any other. It must never throw: that would be a blank page.
 */
export const restoreHeldDrawing = (): boolean => {
  try {
    const raw = window.sessionStorage.getItem(HELD_KEY)
    dropHeldDrawing()
    if (!raw) return false
    const session = readSession(raw)
    if (!session || session.graph.vertices.length === 0) return false
    const extra: unknown = JSON.parse(raw)
    if (!isRecord(extra)) return false
    const origin = extra.cloudOrigin

    absorbIds(session.graph)
    useEditor.setState({
      docId: session.id,
      name: session.name,
      namedByUser: session.namedByUser,
      doc: session.graph,
      graph: new Graph(session.graph),
      savedId: session.savedId,
      savedWhere: session.savedId === null ? null : 'local',
      localStamp: typeof extra.localStamp === 'number' ? extra.localStamp : null,
      cloudOrigin:
        isRecord(origin) && typeof origin.id === 'string'
          ? { id: origin.id, version: typeof origin.version === 'number' ? origin.version : null }
          : null,
      dirty: extra.dirty !== false,
    })
    return true
  } catch {
    return false
  }
}
