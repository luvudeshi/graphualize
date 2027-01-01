/**
 * Writes a worked solution. Anyone may ask; the full text goes only to someone
 * with Pro, and the rest get its opening. The check is made here
 * because anything sent to a browser can be read there.
 */
import { answerRequest } from './_app.js'
import { fail, json, membershipOf, personFrom, readJson } from './_shared.js'

export async function POST(request: Request): Promise<Response> {
  const body = await readJson(request)
  if (body === null) return fail(400, 'That graph could not be read.')
  let hasPro = false
  try {
    const person = await personFrom(request)
    hasPro = person !== null && ((await membershipOf(person))?.active ?? false)
  } catch (error) {
    // Saying "get Pro" to someone who has it would be worse than an error.
    console.error(error)
    return fail(503, 'Your account could not be checked just now. Please try again.')
  }
  const answer = answerRequest(body, hasPro)
  return answer.ok ? json(answer.body) : fail(422, answer.reason)
}
