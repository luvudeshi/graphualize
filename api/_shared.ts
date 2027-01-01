/** What the payment and solution functions have in common. Not a function itself. */

export const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const fail = (status: number, message: string): Response => json({ error: message }, status)

const env = (name: string): string => process.env[name]?.trim() ?? ''

export const config = () => ({
  supabaseUrl: env('VITE_SUPABASE_URL').replace(/\/$/, ''),
  anonKey: env('VITE_SUPABASE_ANON_KEY'),
  serviceKey: env('SUPABASE_SERVICE_ROLE_KEY'),
  stripeKey: env('STRIPE_SECRET_KEY'),
  webhookSecret: env('STRIPE_WEBHOOK_SECRET'),
  siteUrl: (env('VITE_SITE_URL') || 'https://graphualize.app').replace(/\/+$/, ''),
})

/**
 * Whether real money is being taken. Subscriptions started with Stripe's test
 * cards count only while a test key is in place, so none outlives testing.
 */
export const isLive = (): boolean => /^(sk|rk)_live_/.test(config().stripeKey)

const TIMEOUT_MS = 10_000
export const call = (url: string, init: RequestInit = {}): Promise<Response> =>
  fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })

export interface Person {
  id: string
  email: string | null
  token: string
}

/** Who is asking, by Supabase's word and not the browser's. Null when signed out. */
export const personFrom = async (request: Request): Promise<Person | null> => {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  const { supabaseUrl, anonKey } = config()
  if (!token || !supabaseUrl || !anonKey) return null
  const response = await call(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, authorization: `Bearer ${token}` },
  })
  if (response.status === 401 || response.status === 403) return null
  if (!response.ok) throw new Error(`Supabase answered ${response.status} when asked who is signed in.`)
  const user = (await response.json()) as { id?: unknown; email?: unknown }
  if (typeof user.id !== 'string') return null
  return { id: user.id, email: typeof user.email === 'string' ? user.email : null, token }
}

export interface Membership {
  /** True while the paid features are theirs. */
  active: boolean
  /** True when the last payment failed and Stripe is still trying. */
  pastDue: boolean
  /** When the month they have paid for is up. */
  periodEnd: string
  /** When it stops, if they have cancelled. */
  endsAt: string | null
  customer: string
}

/**
 * Stripe renews a subscription within moments of the month ending and says so
 * separately. This much lateness is forgiven, so nobody is locked out between.
 */
const RENEWAL_GRACE_MS = 24 * 60 * 60 * 1000

/** This person's subscription, or null without one. Read as them, so only theirs. */
export const membershipOf = async (person: Person): Promise<Membership | null> => {
  const { supabaseUrl, anonKey } = config()
  const query = new URLSearchParams({
    select: 'status,current_period_end,ends_at,customer',
    user_id: `eq.${person.id}`,
    live: `is.${isLive()}`,
    order: 'current_period_end.desc',
  })
  const response = await call(`${supabaseUrl}/rest/v1/subscriptions?${query}`, {
    headers: { apikey: anonKey, authorization: `Bearer ${person.token}` },
  })
  if (!response.ok) throw new Error(`Supabase answered ${response.status} when asked for subscriptions.`)
  const rows = (await response.json()) as {
    status: string
    current_period_end: string
    ends_at: string | null
    customer: string
  }[]
  const isActive = (row: (typeof rows)[number]) =>
    row.status === 'active' && Date.parse(row.current_period_end) + RENEWAL_GRACE_MS > Date.now()
  const isPastDue = (row: (typeof rows)[number]) => row.status === 'past_due' || row.status === 'unpaid'
  const row = rows.find(isActive) ?? rows.find(isPastDue) ?? rows[0]
  return row
    ? {
        active: isActive(row),
        pastDue: isPastDue(row),
        periodEnd: row.current_period_end,
        endsAt: row.ends_at,
        customer: row.customer,
      }
    : null
}

/** One request to Stripe. A `form` makes it a POST. Throws unless Stripe agrees. */
export const stripe = async (path: string, form?: URLSearchParams): Promise<Record<string, unknown>> => {
  const response = await call(`https://api.stripe.com/v1/${path}`, {
    method: form ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${config().stripeKey}`,
      ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form?.toString(),
  })
  const data = (await response.json()) as Record<string, unknown> & { error?: { message?: string } }
  if (!response.ok) throw new Error(`Stripe answered ${response.status}: ${data.error?.message ?? 'no reason'}`)
  return data
}

/** Reads a small JSON body, or null when it is too large or not JSON. */
export const readJson = async (request: Request, limit = 200_000): Promise<unknown> => {
  const text = await request.text()
  if (text.length > limit) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
