/**
 * What a Pro pass costs and how long it lasts. The server charges from this
 * list and the screen shows it, so a price is changed here and nowhere else.
 * Amounts are in cents. Passes are bought once; nothing renews.
 */
export const PLANS = [
  { id: 'semester', name: 'Semester pass', days: 150, amount: 1200, length: '5 months' },
  { id: 'year', name: 'Year pass', days: 365, amount: 3000, length: '12 months' },
] as const

export type Plan = (typeof PLANS)[number]
export type PlanId = Plan['id']

export const planById = (id: unknown): Plan | undefined => PLANS.find((plan) => plan.id === id)

export const price = (plan: Plan): string => `$${plan.amount / 100}`
