/**
 * Signing in with Google directly, rather than by way of Supabase.
 *
 * When Supabase runs the exchange, Google's account chooser says "to continue
 * to <project>.supabase.co", because that is where it sends people. Here it
 * sends them straight back to this site with a signed ID token in the URL
 * fragment, and Supabase only checks the token. The chooser then names this
 * site, and the account is the same one either way.
 *
 * It needs a client ID, and this site's address among that client's authorised
 * redirect URIs in Google Cloud Console. Anywhere else — a preview, a
 * development server, a fork — sign-in goes through Supabase as before.
 *
 * This module is loaded before the app, so it must stay small and must not
 * import the Supabase client.
 */
import { SITE_URL } from '../pages/site'
import { consumeRememberedRoute } from './redirect'

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''

const ATTEMPT_KEY = 'graphualize:auth:google'

/** The address Google returns to, exactly as it is registered with the client. */
export const GOOGLE_RETURN_URL = `${SITE_URL}/`

export const canSignInDirectly = (id: string = clientId): boolean =>
  id !== '' && typeof window !== 'undefined' && window.location.origin === new URL(SITE_URL).origin

const random = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')

const sha256 = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The address of Google's account chooser for one attempt at signing in.
 *
 * `state` ties the answer to this tab. The nonce ties the token to this
 * attempt: Google signs its hash into the token, and Supabase compares that
 * with the original. Returns null when either cannot be kept, and the caller
 * falls back to the other way in.
 */
export const googleSignInUrl = async (id: string = clientId): Promise<string | null> => {
  try {
    const attempt = { state: random(), nonce: random() }
    window.sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt))
    const query = new URLSearchParams({
      client_id: id,
      redirect_uri: GOOGLE_RETURN_URL,
      response_type: 'id_token',
      scope: 'openid email profile',
      state: attempt.state,
      nonce: await sha256(attempt.nonce),
      prompt: 'select_account',
    })
    return `https://accounts.google.com/o/oauth2/v2/auth?${query}`
  } catch {
    return null
  }
}

export type GoogleReturn = { token: string; nonce: string } | { error: string }

let returned: GoogleReturn | null = null

const readAttempt = (): { state: string; nonce: string } | null => {
  try {
    const raw = window.sessionStorage.getItem(ATTEMPT_KEY)
    window.sessionStorage.removeItem(ATTEMPT_KEY)
    return raw ? (JSON.parse(raw) as { state: string; nonce: string }) : null
  } catch {
    return null
  }
}

/**
 * Takes Google's answer out of the address bar, if there is one, and puts back
 * the route the user left. Runs before the router reads the fragment, so the
 * token is never mistaken for a route or left where it could be copied.
 */
export const captureGoogleReturn = (): void => {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash.startsWith('/')) return
  const answer = new URLSearchParams(hash)
  const token = answer.get('id_token')
  const error = answer.get('error')
  if (!answer.has('state') || (!token && !error)) return

  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  consumeRememberedRoute()

  const attempt = readAttempt()
  if (!attempt || attempt.state !== answer.get('state')) {
    returned = { error: 'That sign-in was not started in this tab. Please try again.' }
  } else if (token) {
    returned = { token, nonce: attempt.nonce }
  } else {
    returned = {
      error: error === 'access_denied' ? 'Sign-in was cancelled.' : `Google returned "${error}".`,
    }
  }
}

/** The captured answer, handed over once. */
export const takeGoogleReturn = (): GoogleReturn | null => {
  const answer = returned
  returned = null
  return answer
}
