/**
 * Pro, as the browser sees it: whether there is a pass, a way to buy one, and
 * a way to ask for a solution. None of this decides anything. The server does
 * (see `api/`), so changing what is here unlocks nothing.
 */
import { create } from 'zustand'
import { getSupabase, isAuthConfigured } from '../auth/client'
import type { GraphDocument, VertexId } from '../graph/model/types'
import { dropHeldDrawing, holdDrawing } from '../state/held'
import { useEditor } from '../state/store'
import type { SolutionResponse } from '../worked/server'
import type { TopicId } from '../worked/solutions'
import type { PlanId } from './plans'

/** Off unless the build turns it on, and never without accounts to hold passes. */
export const isProOffered = (): boolean => import.meta.env.VITE_PRO === '1' && isAuthConfigured()

const UNREACHABLE = 'Could not reach Graphualize. Check your connection and try again.'

type Reply<T> = { ok: true; data: T } | { ok: false; message: string }

const ask = async <T>(path: string, body?: unknown): Promise<Reply<T>> => {
  try {
    const session = await getSupabase()?.auth.getSession()
    const token = session?.data.session?.access_token
    const response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = (await response.json()) as T & { error?: string }
    return response.ok ? { ok: true, data } : { ok: false, message: data.error ?? UNREACHABLE }
  } catch {
    return { ok: false, message: UNREACHABLE }
  }
}

export const fetchSolution = (
  topic: TopicId,
  graph: GraphDocument,
  source?: VertexId,
): Promise<Reply<SolutionResponse>> => ask('/api/solution', { topic, graph, source })

/** Leaves the page. A seam, because a test cannot follow a real navigation. */
export const leave = { to: (url: string): void => window.location.assign(url) }

interface ProState {
  /** When the pass runs out; null without one, or before that is known. */
  expiresAt: string | null
  /** True from coming back from a payment until the pass turns up. */
  confirming: boolean
  buying: PlanId | null
  error: string | null
  refresh: () => Promise<void>
  forget: () => void
  buy: (plan: PlanId) => Promise<void>
  /** Call on arrival: notices someone coming back from the payment page. */
  welcomeBack: () => 'paid' | 'cancelled' | null
  confirm: (waitMs?: number) => Promise<void>
}

const CONFIRM_TRIES = 12

export const usePro = create<ProState>((set, get) => ({
  expiresAt: null,
  confirming: false,
  buying: null,
  error: null,

  refresh: async () => {
    if (!isProOffered()) return
    const reply = await ask<{ expiresAt: string | null }>('/api/checkout')
    if (reply.ok) set({ expiresAt: reply.data.expiresAt })
  },

  forget: () => set({ expiresAt: null, error: null }),

  buy: async (plan) => {
    if (get().buying) return
    set({ buying: plan, error: null })
    const reply = await ask<{ url: string }>('/api/checkout', { plan })
    if (!reply.ok) {
      set({ buying: null, error: reply.message })
      return
    }
    // Paying leaves the page, as signing in does, and the drawing is kept the
    // same way.
    holdDrawing()
    leave.to(reply.data.url)
  },

  welcomeBack: () => {
    const url = new URL(window.location.href)
    const outcome = url.searchParams.get('pro')
    if (outcome !== 'paid' && outcome !== 'cancelled') return null
    url.searchParams.delete('pro')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
    return outcome
  },

  /**
   * Waits for the pass. Stripe tells the server about a payment separately,
   * usually before the browser is back but sometimes a few seconds after.
   */
  confirm: async (waitMs = 2000) => {
    set({ confirming: true })
    const before = get().expiresAt
    for (let i = 0; i < CONFIRM_TRIES; i++) {
      await get().refresh()
      const { expiresAt } = get()
      if (expiresAt && expiresAt !== before) break
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
    set({ confirming: false })
    const { expiresAt } = get()
    const notify = useEditor.getState().notify
    if (expiresAt) notify(`Your Pro pass is on until ${passDate(expiresAt)}.`, 'success')
    else {
      notify(
        'Your payment went through, but the pass has not arrived yet. It will be added to your account; try again in a few minutes.',
        'info',
      )
    }
  },
}))

export const passDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })

if (typeof window !== 'undefined') {
  // Back from the payment page to this one still alive in memory.
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted || !usePro.getState().buying) return
    dropHeldDrawing()
    usePro.setState({ buying: null })
  })
}
