/**
 * Opens Stripe's billing page for the signed-in person, where they can cancel,
 * change their card and see their receipts.
 */
import { config, fail, json, membershipOf, personFrom, stripe } from './_shared.js'

export async function POST(request: Request): Promise<Response> {
  try {
    const person = await personFrom(request)
    if (!person) return fail(401, 'Sign in first, to see your billing.')
    const membership = await membershipOf(person)
    if (!membership) return fail(404, 'There is no subscription on this account.')
    const session = await stripe(
      'billing_portal/sessions',
      new URLSearchParams({ customer: membership.customer, return_url: `${config().siteUrl}/#/graph` }),
    )
    if (typeof session.url !== 'string') throw new Error('Stripe gave no billing page.')
    return json({ url: session.url })
  } catch (error) {
    console.error(error)
    return fail(502, 'The billing page could not be opened. Nothing was changed. Please try again.')
  }
}
