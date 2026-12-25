/**
 * Which challenges have been solved, remembered between visits.
 *
 * The set lives in localStorage as a JSON array of challenge ids. Every access
 * is guarded: the single-file build runs from file://, where touching storage
 * can throw, and a private window may refuse writes. When storage is not
 * there the progress still works for the session — it is held in the store —
 * it just is not there next time.
 */

import { create } from 'zustand'

export const CHALLENGE_PROGRESS_KEY = 'graphualize.challenges.v1'

/** The solved ids as stored. Anything unreadable counts as nothing solved. */
export const loadSolved = (): Set<string> => {
  try {
    const raw = window.localStorage.getItem(CHALLENGE_PROGRESS_KEY)
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((id): id is string => typeof id === 'string'))
  } catch {
    return new Set()
  }
}

/**
 * Adds one id to the stored set and returns the set as it now stands. If the
 * write is refused the returned set still contains the id, so the caller can
 * carry on for the session.
 */
export const markSolved = (id: string): Set<string> => {
  const solved = loadSolved()
  if (solved.has(id)) return solved
  solved.add(id)
  try {
    window.localStorage.setItem(CHALLENGE_PROGRESS_KEY, JSON.stringify([...solved]))
  } catch {
    // Not saved; the store keeps it for as long as the page is open.
  }
  return solved
}

interface ChallengeProgressState {
  solved: Set<string>
  /** Records a challenge as solved. Marking one twice changes nothing. */
  mark: (id: string) => void
}

export const useChallengeProgress = create<ChallengeProgressState>((set, get) => ({
  solved: loadSolved(),
  mark: (id) => {
    if (get().solved.has(id)) return
    // The union, so ids held only in memory (storage unavailable) are kept.
    const stored = markSolved(id)
    set((state) => ({ solved: new Set([...state.solved, ...stored]) }))
  },
}))
