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
 * Whether real money is being taken. Passes bought with Stripe's test cards
 * count only while a test key is in place, so none of them outlives testing.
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

/** When this person's pass runs out, or null without one. Read as them, so only theirs. */
export const passUntil = async (person: Person): Promise<string | null> => {
  const { supabaseUrl, anonKey } = config()
  const query = new URLSearchParams({
    select: 'expires_at',
    user_id: `eq.${person.id}`,
    live: `is.${isLive()}`,
    refunded_at: 'is.null',
    expires_at: `gt.${new Date().toISOString()}`,
    order: 'expires_at.desc',
    limit: '1',
  })
  const response = await call(`${supabaseUrl}/rest/v1/passes?${query}`, {
    headers: { apikey: anonKey, authorization: `Bearer ${person.token}` },
  })
  if (!response.ok) throw new Error(`Supabase answered ${response.status} when asked for passes.`)
  const rows = (await response.json()) as { expires_at: string }[]
  return rows[0]?.expires_at ?? null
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
