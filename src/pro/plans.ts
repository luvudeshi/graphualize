/**
 * What a plan costs. The server charges from this list and the screen shows
 * it, so a price is changed here and nowhere else. Amounts are in cents, each
 * month, until cancelled. Changing one affects new subscribers only.
 */
export const PLANS = [{ id: 'pro', name: 'Pro', amount: 500 }] as const

export type Plan = (typeof PLANS)[number]
export type PlanId = Plan['id']

export const PRO: Plan = PLANS[0]

export const planById = (id: unknown): Plan | undefined => PLANS.find((plan) => plan.id === id)

export const price = (plan: Plan): string => `$${plan.amount / 100}`
