// @vitest-environment node
import { createHmac } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { build } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const solution = await import('../../api/solution')
const checkout = await import('../../api/checkout')
const billing = await import('../../api/billing')
const webhook = await import('../../api/stripe-webhook')

const USER = '11111111-1111-1111-1111-111111111111'
const graph = {
  vertices: [0, 1, 2].map((i) => ({ id: `v${i}`, label: 'ABC'[i], x: i, y: i })),
  edges: [0, 1, 2].map((i) => ({ id: `e${i}`, source: `v${i}`, target: `v${(i + 1) % 3}` })),
  directed: false,
  weighted: false,
}

const FUTURE = '2099-01-01T00:00:00Z'
const row = (over = {}) => ({ status: 'active', current_period_end: FUTURE, ends_at: null, customer: 'cus_1', ...over })

/** Supabase and Stripe, as far as these functions can tell. */
const world = { rows: [] as unknown[], down: false, stores: 200, subscription: {} as Record<string, unknown> }
const calls: { url: string; init: RequestInit }[] = []
const called = (part: string) => calls.filter((c) => c.url.includes(part))

beforeEach(() => {
  Object.assign(world, { rows: [], down: false, stores: 200, subscription: {} })
  calls.length = 0
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_x')
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_x')
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_x')
  vi.stubEnv('VITE_SITE_URL', '')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init })
    if (world.down) throw new TypeError('fetch failed')
    if (url.includes('/auth/v1/user')) {
      const good = new Headers(init.headers).get('authorization') === 'Bearer good'
      return good ? Response.json({ id: USER, email: 'ada@example.com' }) : new Response('', { status: 401 })
    }
    if (url.includes('api.stripe.com/v1/subscriptions/')) return Response.json(world.subscription)
    if (url.includes('api.stripe.com')) return Response.json({ url: 'https://checkout.stripe.com/c/x' })
    if (init.method === 'POST') return new Response('', { status: world.stores })
    return Response.json(world.rows)
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const post = (body: unknown, token?: string) =>
  new Request('https://graphualize.app/api/x', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  })

describe('the file built for the functions', () => {
  it('matches the source (run `npm run build:api` if this fails)', async () => {
    const result = await build({ configFile: 'vite.config.api.ts', logLevel: 'silent', build: { write: false } })
    const { output } = (Array.isArray(result) ? result[0] : result) as { output: { code?: string }[] }
    expect(output).toHaveLength(1)
    expect(output[0]!.code === (await readFile('api/_app.js', 'utf8'))).toBe(true)
  })
})

describe('a solution', () => {
  const ask = async (token?: string, body: unknown = { topic: 'bipartite', graph }) => {
    const response = await solution.POST(post(body, token))
    return { status: response.status, text: await response.text() }
  }

  it('leaves out the later steps entirely without Pro', async () => {
    for (const token of [undefined, 'good', 'forged']) {
      const { status, text } = await ask(token)
      expect(status).toBe(200)
      expect(JSON.parse(text).solution.steps).toHaveLength(2)
      expect(JSON.parse(text).locked).toEqual(['Find the edge that fails', 'Give the odd cycle', 'Conclusion'])
      // Not the text either, which is the part that is for sale.
      expect(text).not.toContain('odd length')
    }
  })

  const steps = async () => JSON.parse((await ask('good')).text).solution.steps.length

  it('is whole with Pro, including a cancelled month already paid for', async () => {
    world.rows = [row()]
    expect(await steps()).toBe(5)
    world.rows = [row({ ends_at: FUTURE })]
    expect(await steps()).toBe(5)
    // An older one that ended does not get in the way.
    world.rows = [row({ status: 'canceled' }), row()]
    expect(await steps()).toBe(5)
  })

  it('is cut short once payment fails, the subscription ends, or the month is long over', async () => {
    for (const status of ['past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused']) {
      world.rows = [row({ status })]
      expect(await steps()).toBe(2)
    }
    const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString()
    world.rows = [row({ current_period_end: ago(48) })]
    expect(await steps()).toBe(2)
    // A renewal a little late in being reported is forgiven.
    world.rows = [row({ current_period_end: ago(1) })]
    expect(await steps()).toBe(5)
  })

  it('asks only about this person, and only for subscriptions paid for in this mode', async () => {
    await ask('good')
    const query = new URL(called('/subscriptions')[0]!.url).searchParams
    expect(query.get('user_id')).toBe(`eq.${USER}`)
    expect(query.get('live')).toBe('is.true')
  })

  it('says it could not check, not "get Pro", when the account service is down', async () => {
    world.down = true
    expect((await ask('good')).status).toBe(503)
  })

  it('refuses nonsense', async () => {
    expect((await ask(undefined, { topic: 'constructor', graph })).status).toBe(422)
    expect((await ask(undefined, { topic: 'bipartite', graph: 7 })).status).toBe(422)
    expect((await ask(undefined, 'x'.repeat(300_000))).status).toBe(400)
  })
})

describe('subscribing', () => {
  const buy = (body: unknown = { plan: 'pro' }, token: string | undefined = 'good') =>
    checkout.POST(post(body, token))

  it('charges the listed price each month, whatever the browser says, to the person signed in', async () => {
    const response = await buy({ plan: 'pro', amount: 1, user_id: 'someone' })
    expect(await response.json()).toEqual({ url: 'https://checkout.stripe.com/c/x' })
    const form = new URLSearchParams(called('api.stripe.com')[0]!.init.body as string)
    expect(form.get('mode')).toBe('subscription')
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('500')
    expect(form.get('line_items[0][price_data][recurring][interval]')).toBe('month')
    expect(form.get('subscription_data[metadata][user_id]')).toBe(USER)
    expect(form.get('customer_email')).toBe('ada@example.com')
  })

  it('never starts a second subscription beside a running or unpaid one', async () => {
    for (const status of ['active', 'past_due']) {
      world.rows = [row({ status })]
      expect((await buy()).status).toBe(409)
    }
    expect(called('api.stripe.com')).toHaveLength(0)
  })

  it('lets someone come back after theirs ended, as the same customer', async () => {
    world.rows = [row({ status: 'canceled' })]
    expect((await buy()).status).toBe(200)
    const form = new URLSearchParams(called('api.stripe.com')[0]!.init.body as string)
    expect(form.get('customer')).toBe('cus_1')
    expect(form.has('customer_email')).toBe(false)
  })

  it('needs an account, a real plan and a configured shop', async () => {
    expect((await checkout.POST(post({ plan: 'pro' }))).status).toBe(401)
    expect((await buy({ plan: 'free' })).status).toBe(400)
    vi.stubEnv('STRIPE_SECRET_KEY', '')
    expect((await buy()).status).toBe(503)
    expect(called('api.stripe.com')).toHaveLength(0)
  })

  it('opens billing for this person’s own customer record, and only with one', async () => {
    expect((await billing.POST(post({}))).status).toBe(401)
    expect((await billing.POST(post({}, 'good'))).status).toBe(404)
    world.rows = [row()]
    expect((await billing.POST(post({ customer: 'cus_other' }, 'good'))).status).toBe(200)
    expect(new URLSearchParams(called('billing_portal')[0]!.init.body as string).get('customer')).toBe('cus_1')
  })
})

describe('what Stripe reports', () => {
  const END = 1_900_000_000
  const iso = new Date(END * 1000).toISOString()
  const subscription = {
    id: 'sub_1',
    status: 'active',
    customer: 'cus_1',
    metadata: { user_id: USER, plan: 'pro' },
    items: { data: [{ current_period_end: END }] },
    cancel_at_period_end: false,
    cancel_at: null,
    ended_at: null,
  }
  const send = async (type: string, { secret = 'whsec_x', age = 0, livemode = true } = {}) => {
    const payload = JSON.stringify({ type, livemode, data: { object: { id: 'sub_1', status: 'stale' } } })
    const t = Math.floor(Date.now() / 1000) - age
    const v1 = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')
    return webhook.POST(
      new Request('https://graphualize.app/api/stripe-webhook', {
        method: 'POST',
        headers: { 'stripe-signature': `t=${t},v1=${v1}` },
        body: payload,
      }),
    )
  }
  const stored = () => JSON.parse(called('db.example/rest/v1/subscriptions').at(-1)!.init.body as string)

  it('records how the subscription stands now, not what an old message said', async () => {
    world.subscription = subscription
    expect((await send('customer.subscription.updated')).status).toBe(200)
    expect(stored()).toMatchObject({
      id: 'sub_1',
      user_id: USER,
      customer: 'cus_1',
      plan: 'pro',
      status: 'active',
      current_period_end: iso,
      ends_at: null,
      live: true,
    })
  })

  it('reads the dates wherever this version of Stripe keeps them', async () => {
    world.subscription = { ...subscription, items: { data: [{}] }, current_period_end: END, cancel_at_period_end: true }
    await send('customer.subscription.updated')
    expect(stored()).toMatchObject({ current_period_end: iso, ends_at: iso })
    world.subscription = { ...subscription, cancel_at: END }
    await send('customer.subscription.updated')
    expect(stored().ends_at).toBe(iso)
  })

  it('ignores a forged, stale or wrong-mode message, and subscriptions to anything else', async () => {
    world.subscription = subscription
    expect((await send('customer.subscription.created', { secret: 'guess' })).status).toBe(400)
    expect((await send('customer.subscription.created', { age: 900 })).status).toBe(400)
    await send('customer.subscription.created', { livemode: false })
    await send('invoice.paid')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', '')
    expect((await send('customer.subscription.created', { secret: '' })).status).toBe(400)
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_x')
    world.subscription = { ...subscription, metadata: {} }
    expect((await send('customer.subscription.created')).status).toBe(200)
    expect(called('db.example')).toHaveLength(0)
  })

  it('asks Stripe to send it again when it could not be stored', async () => {
    world.subscription = subscription
    world.stores = 500
    expect((await send('customer.subscription.created')).status).toBe(500)
  })
})
