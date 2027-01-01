import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SITE_URL } from '../pages/site'
import {
  canSignInDirectly,
  captureGoogleReturn,
  googleSignInUrl,
  GOOGLE_RETURN_URL,
  takeGoogleReturn,
} from './google'
import { rememberRoute } from './redirect'

const start = async () => new URL((await googleSignInUrl('client'))!).searchParams
const comeBack = (fragment: string) => {
  window.history.replaceState(null, '', `/#${fragment}`)
  captureGoogleReturn()
  return takeGoogleReturn()
}

beforeEach(() => {
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  takeGoogleReturn()
})

describe('when it is offered', () => {
  it('only with a client ID, and only on the address registered with it', () => {
    expect(canSignInDirectly('client')).toBe(false)
    vi.stubGlobal('location', new URL(`${SITE_URL}/#/graph`))
    expect(canSignInDirectly('client')).toBe(true)
    expect(canSignInDirectly('')).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('leaving for Google', () => {
  it('asks for an ID token back at this site, with a fresh state and hashed nonce', async () => {
    const first = await start()
    expect(Object.fromEntries(first)).toMatchObject({
      client_id: 'client',
      response_type: 'id_token',
      redirect_uri: GOOGLE_RETURN_URL,
      scope: 'openid email profile',
    })
    expect(first.get('nonce')).toMatch(/^[0-9a-f]{64}$/)
    // The original never leaves: Google is only ever given its hash.
    expect(window.sessionStorage.getItem('graphualize:auth:google')).not.toContain(first.get('nonce'))
    expect((await start()).get('state')).not.toBe(first.get('state'))
  })
})

describe('coming back', () => {
  it('takes the token out of the address and puts the route back', async () => {
    window.history.replaceState(null, '', '/#/graph')
    rememberRoute()
    const state = (await start()).get('state')
    const answer = comeBack(`state=${state}&id_token=a.b.c&authuser=0`)
    expect(answer).toMatchObject({ token: 'a.b.c', nonce: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(window.location.hash).toBe('#/graph')
    expect(takeGoogleReturn()).toBeNull()
  })

  it('refuses a token this tab did not ask for, or one used twice', async () => {
    expect(comeBack('state=forged&id_token=a.b.c')).toHaveProperty('error')
    const state = (await start()).get('state')
    expect(comeBack('state=forged&id_token=a.b.c')).toHaveProperty('error')
    expect(comeBack(`state=${state}&id_token=a.b.c`)).toHaveProperty('error')
    expect(window.location.href).not.toContain('a.b.c')
  })

  it('says a cancelled sign-in was cancelled', async () => {
    const state = (await start()).get('state')
    expect(comeBack(`state=${state}&error=access_denied`)).toEqual({ error: 'Sign-in was cancelled.' })
  })

  it('leaves the app’s own routes alone', () => {
    expect(comeBack('/graph?g=K5&state=1&id_token=x')).toBeNull()
    expect(window.location.hash).toBe('#/graph?g=K5&state=1&id_token=x')
    expect(comeBack('')).toBeNull()
  })
})
