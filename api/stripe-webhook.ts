/**
 * Stripe calls this when something happens to a payment. It is the only thing
 * that gives out passes: a browser coming back from the payment page proves
 * nothing, and a signed message from Stripe does.
 *
 * Any answer but a 2xx makes Stripe try again later, for days, so a failure
 * here delays a pass and does not lose it.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { planById } from './_app.js'
import { call, config, fail, isLive, json } from './_shared.js'

/** How old a signed message may be, which limits replaying a captured one. */
const TOLERANCE_S = 300

export const isSigned = (
  payload: string,
  header: string | null,
  secret: string,
  now = Date.now() / 1000,
): boolean => {
  const parts = (header ?? '').split(',').map((part) => part.trim().split('='))
  const time = Number(parts.find(([key]) => key === 't')?.[1])
  if (!secret || !Number.isFinite(time) || Math.abs(now - time) > TOLERANCE_S) return false
  const expected = createHmac('sha256', secret).update(`${time}.${payload}`).digest()
  return parts.some(([key, value]) => {
    if (key !== 'v1' || !value) return false
    const given = Buffer.from(value, 'hex')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
}

interface StripeEvent {
  type: string
  livemode: boolean
  data: { object: Record<string, unknown> }
}

const asAdmin = (path: string, method: string, body: unknown): Promise<Response> => {
  const { supabaseUrl, serviceKey } = config()
  // The newer secret keys are not JWTs and go in `apikey` alone.
  const headers: Record<string, string> = { apikey: serviceKey, 'content-type': 'application/json' }
  if (serviceKey.startsWith('eyJ')) headers.authorization = `Bearer ${serviceKey}`
  return call(`${supabaseUrl}/rest/v1/${path}`, { method, headers, body: JSON.stringify(body) })
}

const stored = async (response: Response): Promise<void> => {
  if (!response.ok) throw new Error(`Supabase answered ${response.status}: ${await response.text()}`)
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

const handle = async (event: StripeEvent): Promise<string> => {
  const object = event.data.object
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      // Some ways of paying finish later, and then the second event reports it.
      if (object.payment_status !== 'paid') return 'not paid yet'
      const metadata = (object.metadata ?? {}) as Record<string, unknown>
      const plan = planById(metadata.plan)
      const user = text(metadata.user_id)
      if (!plan || !user) return 'not a pass'
      await stored(
        await asAdmin('rpc/grant_pass', 'POST', {
          p_user: user,
          p_plan: plan.id,
          p_days: plan.days,
          p_session: object.id,
          p_payment: text(object.payment_intent),
          p_amount: object.amount_total,
          p_currency: object.currency,
          p_live: event.livemode,
        }),
      )
      return 'pass granted'
    }
    case 'charge.refunded': {
      // Only a full refund ends the pass.
      const payment = text(object.payment_intent)
      if (object.refunded !== true || !payment) return 'not a full refund'
      await stored(
        await asAdmin(`passes?payment_intent=eq.${encodeURIComponent(payment)}&refunded_at=is.null`, 'PATCH', {
          refunded_at: new Date().toISOString(),
        }),
      )
      return 'pass ended'
    }
    default:
      return 'ignored'
  }
}

export async function POST(request: Request): Promise<Response> {
  const { webhookSecret, serviceKey, supabaseUrl } = config()
  const payload = await request.text()
  if (!isSigned(payload, request.headers.get('stripe-signature'), webhookSecret)) {
    return fail(400, 'Not signed by Stripe.')
  }
  if (!serviceKey || !supabaseUrl) return fail(503, 'The account service is not configured.')
  try {
    const event = JSON.parse(payload) as StripeEvent
    if (event.livemode !== isLive()) return json({ result: 'from the other mode' })
    return json({ result: await handle(event) })
  } catch (error) {
    console.error(error)
    return fail(500, 'Not recorded. Please send it again.')
  }
}
