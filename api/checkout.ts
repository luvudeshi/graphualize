/**
 * GET says whether the signed-in person has Pro. POST starts a subscription:
 * it asks Stripe for a payment page and returns its address. Card details are
 * typed on Stripe's page and never reach this site.
 */
import { planById } from './_app.js'
import { config, fail, json, membershipOf, personFrom, readJson, stripe } from './_shared.js'

const SIGNED_OUT = 'Sign in first, so Pro can be added to your account.'

export async function GET(request: Request): Promise<Response> {
  try {
    const person = await personFrom(request)
    if (!person) return fail(401, SIGNED_OUT)
    const membership = await membershipOf(person)
    if (!membership) return json({ membership: null })
    const { active, pastDue, periodEnd, endsAt } = membership
    return json({ membership: { active, pastDue, periodEnd, endsAt } })
  } catch (error) {
    console.error(error)
    return fail(503, 'Your account could not be checked just now. Please try again.')
  }
}

export async function POST(request: Request): Promise<Response> {
  const { stripeKey, siteUrl } = config()
  if (!stripeKey) return fail(503, 'Pro is not on sale yet.')
  const plan = planById(((await readJson(request, 1000)) as { plan?: unknown } | null)?.plan)
  if (!plan) return fail(400, 'That is not a plan we sell.')
  try {
    const person = await personFrom(request)
    if (!person) return fail(401, SIGNED_OUT)
    const membership = await membershipOf(person)
    // Two subscriptions would charge twice for the same thing.
    if (membership?.active || membership?.pastDue) {
      return fail(409, 'You already have a subscription. Open “Manage billing or cancel” in your account menu to change it.')
    }
    const form = new URLSearchParams({
      mode: 'subscription',
      success_url: `${siteUrl}/?pro=paid#/graph`,
      cancel_url: `${siteUrl}/?pro=cancelled#/graph`,
      client_reference_id: person.id,
      // On the subscription itself, so every later message about it says whose it is.
      'subscription_data[metadata][user_id]': person.id,
      'subscription_data[metadata][plan]': plan.id,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(plan.amount),
      'line_items[0][price_data][recurring][interval]': 'month',
      'line_items[0][price_data][product_data][name]': `Graphualize ${plan.name}`,
    })
    // Someone coming back keeps their customer record, and with it their receipts.
    if (membership) form.set('customer', membership.customer)
    else if (person.email) form.set('customer_email', person.email)
    const session = await stripe('checkout/sessions', form)
    if (typeof session.url !== 'string') throw new Error('Stripe gave no payment page.')
    return json({ url: session.url })
  } catch (error) {
    console.error(error)
    return fail(502, 'The payment page could not be opened. Nothing was charged. Please try again.')
  }
}
