/**
 * Authentication state.
 *
 * Deliberately separate from `state/store.ts`: the editor store is the graph,
 * its history and the user's work, and it must not gain a dependency on whether
 * someone is signed in. Nothing in `src/graph/` or the editor store imports
 * this file. Delete this directory and Graphualize still works.
 */
import { create } from 'zustand'
import type { Session, User } from '@supabase/supabase-js'
import { getSupabase, isAuthConfigured, supabaseUrl } from './client'
import { setSignedInProbe, useEditor } from '../state/store'
import { dropHeldDrawing, holdDrawing } from '../state/held'
import { isNetworkFailure } from '../sync/cloud'
import {
  cleanOAuthParamsFromUrl,
  consumeRememberedRoute,
  isOAuthReturn,
  oauthErrorFromUrl,
  redirectTarget,
  rememberRoute,
} from './redirect'
import { canSignInDirectly, googleSignInUrl, takeGoogleReturn } from './google'

/**
 * `unconfigured` is a first-class state, not an error. It is what every test
 * run, every `file://` copy and every fork without a Supabase project sees, and
 * it must render as "no account UI at all" rather than as a broken sign-in.
 */
export type AuthStatus =
  | 'unconfigured'
  | 'loading'
  | 'signedOut'
  | 'signingIn'
  | 'signedIn'

/** The handful of profile fields the UI shows, normalised away from Google's shape. */
export interface AuthProfile {
  id: string
  email: string | null
  name: string | null
  avatarUrl: string | null
}

export interface AuthState {
  status: AuthStatus
  profile: AuthProfile | null
  error: string | null
  initialize: () => void
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  dismissError: () => void
}

/**
 * Google fills different metadata keys depending on the provider version, and
 * a user who signed up another way may have none of them. Everything is
 * optional and the UI falls back to initials, so a missing avatar is a visual
 * detail rather than a crash.
 */
const profileFromUser = (user: User): AuthProfile => {
  const meta = user.user_metadata ?? {}
  const pick = (...keys: string[]): string | null => {
    for (const key of keys) {
      const value = meta[key]
      if (typeof value === 'string' && value.trim() !== '') return value.trim()
    }
    return null
  }
  return {
    id: user.id,
    email: user.email ?? pick('email'),
    name: pick('full_name', 'name', 'user_name', 'preferred_username'),
    avatarUrl: pick('avatar_url', 'picture'),
  }
}

const stateFromSession = (session: Session | null) =>
  session?.user
    ? { status: 'signedIn' as const, profile: profileFromUser(session.user) }
    : { status: 'signedOut' as const, profile: null }

/**
 * Everything the editor needs to do when the account changes.
 *
 * Signing in copies the graphs saved in this browser into the account, then
 * loads the account's list. Signing out drops what came from the account and
 * shows this browser's saved graphs again, which is where saves now go.
 */
let adoptedThisSession = false

const onSignedIn = async (): Promise<void> => {
  const editor = useEditor.getState()
  try {
    if (!adoptedThisSession) {
      adoptedThisSession = true
      await editor.syncLocalIntoAccount()
    }
    await editor.refreshDocuments()
  } catch {
    // Nothing here may take the editor down: the worst case is a list that
    // refreshes on the next visit, with every local original still in place.
  }
}

const onSignedOut = (): void => {
  adoptedThisSession = false
  const editor = useEditor.getState()
  editor.forgetDocuments()
  void editor.refreshDocuments()
}

/**
 * Whether the Supabase project answers at all.
 *
 * Signing in is a full-page redirect to the project. When the project is
 * paused or deleted its hostname stops resolving, and the redirect lands the
 * user on a browser error page with no way back. A `no-cors` request needs no
 * CORS headers and resolves for any HTTP answer, so it rejects only when
 * nothing answered — exactly the case worth stopping for.
 */
const PROBE_TIMEOUT_MS = 8000

const projectIsReachable = async (): Promise<boolean> => {
  const base = supabaseUrl()
  if (!base) return false
  try {
    await fetch(`${base.replace(/\/$/, '')}/auth/v1/health`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    return true
  } catch {
    return false
  }
}

export const SIGN_IN_UNAVAILABLE =
  'Google sign-in is unavailable right now because the account service could not be reached. Saving still works: graphs are kept in this browser until you can sign in.'

/**
 * The account notice is rendered on the home page only; the workbench reports
 * through its status bar. A failed sign-in says why in both, so it is never
 * just a button that silently stopped spinning.
 */
const reportSignInFailure = (message: string) => {
  useEditor.getState().notify(`Sign-in did not complete. ${message}`, 'error')
}

/** Leaves the page. A seam, because a test cannot follow a real navigation. */
export const browser = {
  goTo: (url: string): void => window.location.assign(url),
}

let subscribed = false

export const useAuth = create<AuthState>((set) => ({
  status: isAuthConfigured() ? 'loading' : 'unconfigured',
  profile: null,
  error: null,

  /**
   * Restores an existing session and then keeps following it.
   *
   * `getSession()` reads the persisted tokens synchronously from storage, which
   * is what makes a refresh keep you signed in. `onAuthStateChange` then covers
   * the rest of the lifecycle: the token refresh timer, a sign-out performed in
   * another tab, and the `SIGNED_IN` that arrives after the PKCE code in the
   * URL has been exchanged.
   */
  initialize: () => {
    const supabase = getSupabase()
    if (!supabase) {
      set({ status: 'unconfigured', profile: null })
      return
    }
    if (subscribed) return
    subscribed = true

    // Back from Google's page to this one still alive in memory: nothing was
    // lost, and the button must not go on saying "Opening Google…".
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return
      dropHeldDrawing()
      if (useAuth.getState().status === 'signingIn') set({ status: 'signedOut' })
    })

    const returning = isOAuthReturn()
    const providerError = oauthErrorFromUrl()
    if (providerError) {
      set({ error: providerError })
      cleanOAuthParamsFromUrl()
    }

    // Back from Google with an ID token: Supabase checks it and starts the
    // session, and only then is the session read below.
    const answer = takeGoogleReturn()
    const exchanged =
      answer && 'token' in answer
        ? supabase.auth
            .signInWithIdToken({ provider: 'google', token: answer.token, nonce: answer.nonce })
            .then(({ error }) =>
              error ? (isNetworkFailure(error) ? SIGN_IN_UNAVAILABLE : error.message) : null,
            )
            .catch(() => SIGN_IN_UNAVAILABLE)
        : Promise.resolve(answer ? answer.error : null)

    exchanged
      .then(async (problem) => {
        const session = await supabase.auth.getSession()
        if (problem && !session.data.session) {
          set({ error: problem })
          reportSignInFailure(problem)
        }
        return session
      })
      .then(({ data, error }) => {
        if (error) {
          // Unreachable is not a sign-in failure the user can act on, and
          // supabase-js keeps the stored session through it: when the project
          // answers again its refresh timer signs the user back in by itself.
          set({
            status: 'signedOut',
            profile: null,
            error: isNetworkFailure(error) ? null : error.message,
          })
          return
        }
        const alreadySignedIn = useAuth.getState().status === 'signedIn'
        set(stateFromSession(data.session))
        if (data.session && !alreadySignedIn) void onSignedIn()
      })
      .catch(() => {
        // Offline, or the project is unreachable. The workbench does not
        // depend on any of this, so it degrades to "signed out" and says
        // nothing further.
        set({ status: 'signedOut', profile: null })
      })

    supabase.auth.onAuthStateChange((event, session) => {
      const wasSignedIn = useAuth.getState().status === 'signedIn'
      set({ ...stateFromSession(session), ...(session ? { error: null } : {}) })

      if (session && !wasSignedIn) void onSignedIn()
      if (!session && wasSignedIn) onSignedOut()

      if (event === 'SIGNED_IN' && returning) {
        cleanOAuthParamsFromUrl()
        consumeRememberedRoute()
      }
    })
  },

  signInWithGoogle: async () => {
    const supabase = getSupabase()
    if (!supabase) return
    set({ status: 'signingIn', error: null })
    if (!(await projectIsReachable())) {
      set({ status: 'signedOut', error: SIGN_IN_UNAVAILABLE })
      reportSignInFailure(SIGN_IN_UNAVAILABLE)
      return
    }
    rememberRoute()
    const direct = canSignInDirectly() ? await googleSignInUrl() : null
    // Last thing before leaving, so it is what is on screen now.
    holdDrawing()
    if (direct) {
      browser.goTo(direct)
      return
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectTarget(),
        // Google only returns a refresh token when it is asked to, and only
        // re-consents when told to; without these a returning user can end up
        // with a session that cannot be refreshed.
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    })
    if (error) {
      dropHeldDrawing()
      set({ status: 'signedOut', error: error.message })
      reportSignInFailure(error.message)
      return
    }
    // On success the browser is navigating away; leaving the status at
    // `signingIn` keeps the button in its pending state until it does.
  },

  /**
   * Ends the session and nothing else.
   *
   * Graphs saved in this browser, the working document and every editor
   * preference live under `graphualize:*` in local storage and are untouched.
   * Signing out returns the user to exactly the anonymous experience they would
   * have had without ever signing in — with their work still in front of them.
   */
  signOut: async () => {
    const supabase = getSupabase()
    if (!supabase) return
    try {
      await supabase.auth.signOut()
    } catch {
      /* Falls through: the local session is gone either way. */
    }
    // Unconditionally signed out, even when the network call failed. supabase-js
    // clears the stored session before it calls the server, so the user IS
    // signed out on this device; reporting an error here — or worse, leaving
    // their face in the header — would describe a state that no longer exists.
    // The server-side token revocation is what may not have happened, and that
    // resolves on its own when the refresh token next fails.
    set({ status: 'signedOut', profile: null, error: null })
    onSignedOut()
  },

  dismissError: () => set({ error: null }),
}))

// The editor store asks "is anyone signed in?" before saving. It imports
// nothing from here; the answer is handed to it instead.
setSignedInProbe(() => useAuth.getState().status === 'signedIn')

/** Test seam: lets a test re-run `initialize` against a fresh mock. */
export const resetAuthSubscriptionForTests = (): void => {
  subscribed = false
  useAuth.setState({
    status: isAuthConfigured() ? 'loading' : 'unconfigured',
    profile: null,
    error: null,
  })
}

/**
 * Initials for the avatar fallback: "Ada Lovelace" becomes "AL".
 *
 * Falling back to an email uses only the local part — the domain is not part of
 * anyone's name, and "ada@example.com" should read as "A", not "AE".
 */
export const initialsFor = (profile: AuthProfile): string => {
  const source = profile.name ?? profile.email?.split('@')[0] ?? '?'
  const words = source.split(/[\s._-]+/).filter(Boolean)
  const letters = words.slice(0, 2).map((word) => word[0] ?? '')
  return (letters.join('') || source[0] || '?').toUpperCase()
}
