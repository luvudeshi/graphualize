/**
 * What the functions in `api/` need from the app, gathered so it can be built
 * into one plain file for them (`api/_app.js`, by `vite.config.api.ts`).
 * Vercel does not bundle functions, and Node cannot follow the app's own
 * imports, which leave out file extensions.
 */
import { readSession } from '../state/documents'
import { isTopic, workedSolution, type WorkedSolution, type WorkedStep } from './solutions'

export { planById } from '../pro/plans'

/** How much of a solution is shown to someone without a pass. */
export const FREE_STEPS = 2

export interface SolutionResponse {
  solution: WorkedSolution
  /** Titles of the steps held back; empty when everything was sent. */
  locked: string[]
}

export type Answer = { ok: true; body: SolutionResponse } | { ok: false; reason: string }

/** Writes the solution asked for. Without a pass, only its opening leaves here. */
export const answerRequest = (input: unknown, hasPass: boolean): Answer => {
  const request = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  if (!isTopic(request.topic)) return { ok: false, reason: 'That is not a topic with a worked solution.' }
  const session = readSession(JSON.stringify({ graph: request.graph }))
  if (!session) return { ok: false, reason: 'That graph could not be read.' }
  const source = typeof request.source === 'string' ? request.source : undefined
  const result = workedSolution(request.topic, session.graph, source)
  if (!result.ok) return result
  const { solution } = result
  if (hasPass) return { ok: true, body: { solution, locked: [] } }
  const shown: WorkedStep[] = solution.steps.slice(0, FREE_STEPS)
  return {
    ok: true,
    body: {
      solution: { ...solution, steps: shown },
      locked: solution.steps.slice(FREE_STEPS).map((step) => step.title),
    },
  }
}
