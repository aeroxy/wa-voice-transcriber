import * as store from './transcript-store'

/**
 * Hands stored transcripts to other code on the WhatsApp page that asks for them.
 *
 * Written for Date Bro, whose WhatsApp import runs in the page's main world and
 * reads the chat out of WhatsApp's own store. A voice note comes out of that as a
 * bare "voice message 0:42"; the words are here, in this extension's storage,
 * which another extension cannot read. The page is the one place both run, so
 * the handoff goes through it: no extension ids, no extra permission.
 *
 * Read-only, and it only hands back what was already transcribed. Nothing asked
 * through here reaches QuillBot: that still takes a trusted click on the button.
 * Anything on web.whatsapp.com can ask, which means WhatsApp itself, and it holds
 * the audio these were made from.
 *
 *   ask:    window.postMessage({ wavt: 'transcripts?', nonce, items: [{ id, filehash }] })
 *   answer: window.postMessage({ wavt: 'transcripts', nonce, texts: { [id]: text } })
 *
 * `id` is the row's `data-id` (the last field of WhatsApp's message key) and
 * `filehash` the message's own: an entry made from other audio is left out, as
 * `get` leaves it out.
 */

/** Set on `<html>` once this is listening, so an asker knows whether to ask at all. */
export const BRIDGE_ATTR = 'data-wavt-bridge'
/** A bound on one ask, so a malformed one can't turn into an unbounded storage read. */
const MAX_ITEMS = 20000

type Item = { id: string; filehash: string }
export type Answer = { wavt: 'transcripts'; nonce: string; texts: Record<string, string> }

/** The reply to a message, or null when the message is not an ask. */
export async function answer(data: unknown): Promise<Answer | null> {
  if (typeof data !== 'object' || data === null) return null
  const { wavt, nonce, items } = data as Record<string, unknown>
  if (wavt !== 'transcripts?' || typeof nonce !== 'string' || !Array.isArray(items)) return null
  const asked = items
    .slice(0, MAX_ITEMS)
    .filter(
      (i): i is Item =>
        typeof i === 'object' &&
        i !== null &&
        typeof (i as Item).id === 'string' &&
        typeof (i as Item).filehash === 'string',
    )
  let texts: Record<string, string> = {}
  try {
    texts = await store.getMany(asked)
  } catch {
    // The extension was reloaded under a live page. Answered all the same, empty,
    // so the asker isn't left waiting out its timeout.
  }
  return { wavt: 'transcripts', nonce, texts }
}

export function startBridge(win: Window = window): void {
  win.addEventListener('message', (event) => {
    // Only the page itself, not a frame inside it.
    if (event.source !== win) return
    void answer(event.data).then((reply) => {
      if (reply) win.postMessage(reply, win.location.origin)
    })
  })
  win.document.documentElement.setAttribute(BRIDGE_ATTR, '1')
}
