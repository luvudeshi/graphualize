import { useEffect } from 'react'
import { isDrawingHeld } from '../state/held'
import { useEditor } from '../state/store'

/**
 * Warns before a reload or a closed tab throws the graph away.
 *
 * Nothing is autosaved: a graph survives by being saved — to the account, or to
 * this browser when signed out — and that is the whole rule. The rule is
 * defensible — but only if it is never a surprise. This is the browser's own "Leave site?" prompt, raised
 * exactly when leaving would actually destroy something.
 *
 * Browsers only honour this after the page has been interacted with, and they
 * show their own wording rather than any message supplied here. Neither matters:
 * anyone with an unsaved graph has by definition interacted with the page, and
 * the browser's wording is the one people recognise.
 */
export const ConfirmLeave = () => {
  const dirty = useEditor((s) => s.dirty)
  const hasContent = useEditor((s) => s.doc.vertices.length > 0)

  useEffect(() => {
    if (!dirty || !hasContent) return

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Leaving to sign in, with the graph set aside to be put back.
      if (isDrawingHeld()) return
      event.preventDefault()
      // Still set for older browsers, which required a truthy returnValue.
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty, hasContent])

  return null
}
