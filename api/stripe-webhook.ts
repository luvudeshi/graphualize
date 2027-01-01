/**
 * Stripe calls this when something happens to a subscription. It is the only
 * thing that turns Pro on or off: a browser coming back from the payment page proves
 * nothing, and a signed message from Stripe does.
 *
 * Any answer but a 2xx makes Stripe try again later, for days, so a failure
 * here delays the news and does not lose it.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { planById } from './_app.js'
import { call, config, fail, isLive, json, stripe } from './_shared.js'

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

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** Stripe counts in seconds. */
const date = (value: unknown): string | null =>
  typeof value === 'number' ? new Date(value * 1000).toISOString() : null

/** When the paid month ends. Newer versions of Stripe's API keep it on the item. */
const periodEnd = (subscription: Record<string, unknown>): string | null => {
  const items = subscription.items as { data?: { current_period_end?: unknown }[] } | undefined
  return date(items?.data?.[0]?.current_period_end) ?? date(subscription.current_period_end)
}

const store = async (row: Record<string, unknown>): Promise<void> => {
  const { supabaseUrl, serviceKey } = config()
  const headers: Record<string, string> = {
    apikey: serviceKey,
    'content-type': 'application/json',
    prefer: 'resolution=merge-duplicates',
  }
  // The newer secret keys are not JWTs and go in `apikey` alone.
  if (serviceKey.startsWith('eyJ')) headers.authorization = `Bearer ${serviceKey}`
  const response = await call(`${supabaseUrl}/rest/v1/subscriptions?on_conflict=id`, {
    method: 'POST',
    headers,
    body: JSON.stringify(row),
  })
  if (!response.ok) throw new Error(`Supabase answered ${response.status}: ${await response.text()}`)
}

const handle = async (event: StripeEvent): Promise<string> => {
  if (!event.type.startsWith('customer.subscription.')) return 'ignored'
  const id = text(event.data.object.id)
  if (!id) return 'ignored'
  // Messages can arrive late or out of order, so this asks how things stand now
  // and does not trust what the message says.
  const now = await stripe(`subscriptions/${encodeURIComponent(id)}`)
  const metadata = (now.metadata ?? {}) as Record<string, unknown>
  const plan = planById(metadata.plan)
  const user = text(metadata.user_id)
  if (!plan || !user) return 'not one of ours'
  const end = periodEnd(now)
  if (!end) throw new Error(`Subscription ${id} has no end to its month.`)
  await store({
    id,
    user_id: user,
    customer: text(now.customer),
    plan: plan.id,
    status: now.status,
    current_period_end: end,
    ends_at: date(now.ended_at) ?? date(now.cancel_at) ?? (now.cancel_at_period_end === true ? end : null),
    live: event.livemode,
    updated_at: new Date().toISOString(),
  })
  return `recorded as ${String(now.status)}`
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
