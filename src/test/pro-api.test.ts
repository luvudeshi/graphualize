// @vitest-environment node
import { createHmac } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { build } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const solution = await import('../../api/solution')
const checkout = await import('../../api/checkout')
const webhook = await import('../../api/stripe-webhook')

const USER = '11111111-1111-1111-1111-111111111111'
const graph = {
  vertices: [0, 1, 2].map((i) => ({ id: `v${i}`, label: 'ABC'[i], x: i, y: i })),
  edges: [0, 1, 2].map((i) => ({ id: `e${i}`, source: `v${i}`, target: `v${(i + 1) % 3}` })),
  directed: false,
  weighted: false,
}

/** Supabase and Stripe, as far as these functions can tell. */
const world = { pass: null as string | null, down: false, grants: 200 }
const calls: { url: string; init: RequestInit }[] = []
const called = (part: string) => calls.filter((c) => c.url.includes(part))

beforeEach(() => {
  Object.assign(world, { pass: null, down: false, grants: 200 })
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
    if (url.includes('api.stripe.com')) return Response.json({ url: 'https://checkout.stripe.com/c/x' })
    if (init.method === 'POST' || init.method === 'PATCH') return new Response('', { status: world.grants })
    return Response.json(world.pass ? [{ expires_at: world.pass }] : [])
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

  it('leaves out the later steps entirely without a pass', async () => {
    for (const token of [undefined, 'good', 'forged']) {
      const { status, text } = await ask(token)
      expect(status).toBe(200)
      expect(JSON.parse(text).solution.steps).toHaveLength(2)
      expect(JSON.parse(text).locked).toEqual(['Find the edge that fails', 'Give the odd cycle', 'Conclusion'])
      // Not the text either, which is the part that is for sale.
      expect(text).not.toContain('odd length')
    }
  })

  it('is whole with one', async () => {
    world.pass = '2099-01-01T00:00:00Z'
    const { text } = await ask('good')
    expect(JSON.parse(text).solution.steps).toHaveLength(5)
    expect(JSON.parse(text).locked).toEqual([])
  })

  it('asks only for a pass of this person, unspent, unrefunded and paid for in this mode', async () => {
    await ask('good')
    const query = new URL(called('/passes')[0]!.url).searchParams
    expect(query.get('user_id')).toBe(`eq.${USER}`)
    expect(query.get('live')).toBe('is.true')
    expect(query.get('refunded_at')).toBe('is.null')
    expect(query.get('expires_at')).toMatch(/^gt\.20/)
  })

  it('says it could not check, not "buy a pass", when the account service is down', async () => {
    world.down = true
    expect((await ask('good')).status).toBe(503)
  })

  it('refuses nonsense', async () => {
    expect((await ask(undefined, { topic: 'constructor', graph })).status).toBe(422)
    expect((await ask(undefined, { topic: 'bipartite', graph: 7 })).status).toBe(422)
    expect((await ask(undefined, 'x'.repeat(300_000))).status).toBe(400)
  })
})

describe('buying', () => {
  it('charges the listed price, whatever the browser says, to the person signed in', async () => {
    const response = await checkout.POST(post({ plan: 'semester', amount: 1, user_id: 'someone' }, 'good'))
    expect(await response.json()).toEqual({ url: 'https://checkout.stripe.com/c/x' })
    const form = new URLSearchParams(called('api.stripe.com')[0]!.init.body as string)
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('1200')
    expect(form.get('metadata[user_id]')).toBe(USER)
    expect(form.get('mode')).toBe('payment')
    expect(form.get('success_url')).toBe('https://graphualize.app/?pro=paid#/graph')
  })

  it('needs an account, a real plan and a configured shop', async () => {
    expect((await checkout.POST(post({ plan: 'semester' }))).status).toBe(401)
    expect((await checkout.POST(post({ plan: 'free' }, 'good'))).status).toBe(400)
    vi.stubEnv('STRIPE_SECRET_KEY', '')
    expect((await checkout.POST(post({ plan: 'semester' }, 'good'))).status).toBe(503)
    expect(called('api.stripe.com')).toHaveLength(0)
  })
})

describe('what Stripe reports', () => {
  const paid = {
    id: 'cs_1',
    payment_status: 'paid',
    payment_intent: 'pi_1',
    amount_total: 1200,
    currency: 'usd',
    metadata: { user_id: USER, plan: 'semester' },
  }
  const send = async (type: string, object: unknown, { secret = 'whsec_x', age = 0, livemode = true } = {}) => {
    const payload = JSON.stringify({ type, livemode, data: { object } })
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

  it('grants a pass for a paid session', async () => {
    expect((await send('checkout.session.completed', paid)).status).toBe(200)
    expect(JSON.parse(called('rpc/grant_pass')[0]!.init.body as string)).toMatchObject({
      p_user: USER,
      p_plan: 'semester',
      p_days: 150,
      p_session: 'cs_1',
      p_live: true,
    })
  })

  it('grants nothing to a forged, stale, unpaid or wrong-mode message', async () => {
    expect((await send('checkout.session.completed', paid, { secret: 'guess' })).status).toBe(400)
    expect((await send('checkout.session.completed', paid, { age: 900 })).status).toBe(400)
    await send('checkout.session.completed', { ...paid, payment_status: 'unpaid' })
    await send('checkout.session.completed', paid, { livemode: false })
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', '')
    expect((await send('checkout.session.completed', paid, { secret: '' })).status).toBe(400)
    expect(called('db.example')).toHaveLength(0)
  })

  it('asks Stripe to send it again when the pass could not be stored', async () => {
    world.grants = 500
    expect((await send('checkout.session.completed', paid)).status).toBe(500)
  })

  it('ends the pass on a full refund only', async () => {
    await send('charge.refunded', { refunded: false, payment_intent: 'pi_1' })
    expect(called('passes')).toHaveLength(0)
    await send('charge.refunded', { refunded: true, payment_intent: 'pi_1' })
    expect(called('passes')[0]!.init.method).toBe('PATCH')
    expect(called('passes')[0]!.url).toContain('payment_intent=eq.pi_1')
  })
})
