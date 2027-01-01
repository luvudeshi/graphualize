/**
 * GET says when the signed-in person's pass runs out. POST starts a purchase:
 * it asks Stripe for a payment page and returns its address. Card details are
 * typed on Stripe's page and never reach this site.
 */
import { planById } from './_app.js'
import { call, config, fail, json, passUntil, personFrom, readJson } from './_shared.js'

const SIGNED_OUT = 'Sign in first, so the pass can be added to your account.'

export async function GET(request: Request): Promise<Response> {
  try {
    const person = await personFrom(request)
    if (!person) return fail(401, SIGNED_OUT)
    return json({ expiresAt: await passUntil(person) })
  } catch (error) {
    console.error(error)
    return fail(503, 'Your account could not be checked just now. Please try again.')
  }
}

export async function POST(request: Request): Promise<Response> {
  const { stripeKey, siteUrl } = config()
  if (!stripeKey) return fail(503, 'Passes are not on sale yet.')
  const plan = planById(((await readJson(request, 1000)) as { plan?: unknown } | null)?.plan)
  if (!plan) return fail(400, 'That is not a pass we sell.')
  try {
    const person = await personFrom(request)
    if (!person) return fail(401, SIGNED_OUT)
    const form = new URLSearchParams({
      mode: 'payment',
      success_url: `${siteUrl}/?pro=paid#/graph`,
      cancel_url: `${siteUrl}/?pro=cancelled#/graph`,
      client_reference_id: person.id,
      'metadata[user_id]': person.id,
      'metadata[plan]': plan.id,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(plan.amount),
      'line_items[0][price_data][product_data][name]': `Graphualize Pro: ${plan.name}`,
      'line_items[0][price_data][product_data][description]': `${plan.length} of full worked solutions. One payment; does not renew.`,
    })
    if (person.email) form.set('customer_email', person.email)
    const response = await call('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${stripeKey}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    })
    const session = (await response.json()) as { url?: string; error?: { message?: string } }
    if (!response.ok || !session.url) {
      throw new Error(`Stripe answered ${response.status}: ${session.error?.message ?? 'no payment page'}`)
    }
    return json({ url: session.url })
  } catch (error) {
    console.error(error)
    return fail(502, 'The payment page could not be opened. Nothing was charged. Please try again.')
  }
}
