/**
 * Pro, as the browser sees it: whether this account has it, ways to get it and
 * to manage it, and a way to ask for a solution. None of this decides anything. The server does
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

/** Off unless the build turns it on, and never without accounts to hold it. */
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

export interface Membership {
  active: boolean
  /** The last payment failed, and Stripe is still trying. */
  pastDue: boolean
  periodEnd: string
  /** When it stops, if it has been cancelled. */
  endsAt: string | null
}

interface ProState {
  /** Null without a subscription, or before that is known. */
  membership: Membership | null
  /** True from coming back from a payment until the server has heard of it. */
  confirming: boolean
  /** Set while another page is being opened. */
  leaving: 'checkout' | 'billing' | null
  error: string | null
  refresh: () => Promise<void>
  forget: () => void
  subscribe: (plan: PlanId) => Promise<void>
  manageBilling: () => Promise<void>
  /** Call on arrival: notices someone coming back from the payment page. */
  welcomeBack: () => 'paid' | 'cancelled' | null
  confirm: (waitMs?: number) => Promise<void>
}

const CONFIRM_TRIES = 12

export const usePro = create<ProState>((set, get) => {
  /** Asks the server for one of Stripe's pages and goes there. */
  const visit = async (leaving: 'checkout' | 'billing', body: unknown) => {
    if (get().leaving) return
    set({ leaving, error: null })
    const reply = await ask<{ url: string }>(`/api/${leaving}`, body)
    if (!reply.ok) {
      set({ leaving: null, error: reply.message })
      useEditor.getState().notify(reply.message, 'error')
      return
    }
    // This leaves the page, as signing in does, and the drawing is kept the
    // same way.
    holdDrawing()
    leave.to(reply.data.url)
  }

  return {
    membership: null,
    confirming: false,
    leaving: null,
    error: null,

    refresh: async () => {
      if (!isProOffered()) return
      const reply = await ask<{ membership: Membership | null }>('/api/checkout')
      if (reply.ok) set({ membership: reply.data.membership })
    },

    forget: () => set({ membership: null, error: null }),

    subscribe: (plan) => visit('checkout', { plan }),
    manageBilling: () => visit('billing', {}),

    welcomeBack: () => {
      const url = new URL(window.location.href)
      const outcome = url.searchParams.get('pro')
      if (outcome !== 'paid' && outcome !== 'cancelled') return null
      url.searchParams.delete('pro')
      window.history.replaceState(null, '', url.pathname + url.search + url.hash)
      return outcome
    },

    /**
     * Waits for Pro to come on. Stripe tells the server about a payment
     * separately, usually before the browser is back but sometimes a few
     * seconds after.
     */
    confirm: async (waitMs = 2000) => {
      set({ confirming: true })
      for (let i = 0; i < CONFIRM_TRIES; i++) {
        await get().refresh()
        if (get().membership?.active) break
        await new Promise((resolve) => setTimeout(resolve, waitMs))
      }
      set({ confirming: false })
      const notify = useEditor.getState().notify
      if (get().membership?.active) notify('Pro is on. Thank you!', 'success')
      else {
        notify(
          'Stripe has your payment, but Pro has not come on yet. It will be added to your account; look again in a few minutes before paying twice.',
          'info',
        )
      }
    },
  }
})

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })

/** Where a subscription stands, in a sentence. */
export const membershipLine = ({ active, pastDue, periodEnd, endsAt }: Membership): string => {
  if (active) return endsAt ? `Pro is cancelled and stays on until ${day(endsAt)}.` : `Pro renews on ${day(periodEnd)}.`
  if (pastDue) return 'Your last Pro payment did not go through. Update your card to get Pro back.'
  return 'Your Pro subscription has ended.'
}

if (typeof window !== 'undefined') {
  // Back from one of Stripe's pages to this one still alive in memory.
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted || !usePro.getState().leaving) return
    dropHeldDrawing()
    usePro.setState({ leaving: null })
  })
}
