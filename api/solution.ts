/**
 * Writes a worked solution. Anyone may ask; the full text goes only to someone
 * with a Pro pass, and the rest get its opening. The check is made here
 * because anything sent to a browser can be read there.
 */
import { answerRequest } from './_app.js'
import { fail, json, passUntil, personFrom, readJson } from './_shared.js'

export async function POST(request: Request): Promise<Response> {
  const body = await readJson(request)
  if (body === null) return fail(400, 'That graph could not be read.')
  let hasPass = false
  try {
    const person = await personFrom(request)
    hasPass = person !== null && (await passUntil(person)) !== null
  } catch (error) {
    // Saying "buy a pass" to someone who has one would be worse than an error.
    console.error(error)
    return fail(503, 'Your account could not be checked just now. Please try again.')
  }
  const answer = answerRequest(body, hasPass)
  return answer.ok ? json(answer.body) : fail(422, answer.reason)
}
