/// <reference types="bun" />
import { GlobalRegistrator } from '@happy-dom/global-registrator'
if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register()

import { beforeEach, describe, expect, test } from 'bun:test'
import { answer, BRIDGE_ATTR, startBridge } from './bridge'
import * as store from './transcript-store'

/**
 * The handoff to other code on the page (Date Bro's WhatsApp import). It may
 * only hand back what is stored, and only what was made from the audio named.
 */

const AUDIO = 'j60pavpmJRtwH6+8UFKdV2gk/HJwGgAJ3EGt0S3YMBc='
const OTHER_AUDIO = '2PLNyG8fuMUQ5QXrlGG84953/bNnVf8pm5DL/lOONI0='

let data: Record<string, unknown>
beforeEach(() => {
  data = {}
  ;(globalThis as { chrome?: unknown }).chrome = {
    storage: {
      local: {
        get: async (key: string | string[] | null) => {
          if (key === null) return { ...data }
          const keys = Array.isArray(key) ? key : [key]
          return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))
        },
        set: async (items: Record<string, unknown>) => void Object.assign(data, items),
        remove: async (keys: string[]) => void keys.forEach((k) => delete data[k]),
      },
    },
  }
})

describe('answer', () => {
  test('hands back the stored transcripts made from the audio named', async () => {
    await store.set('A1', AUDIO, 'see u at 8')
    await store.set('A2', OTHER_AUDIO, 'made from other audio')
    const reply = await answer({
      wavt: 'transcripts?',
      nonce: 'n1',
      items: [
        { id: 'A1', filehash: AUDIO },
        { id: 'A2', filehash: AUDIO },
        { id: 'A3', filehash: AUDIO },
      ],
    })
    expect(reply).toEqual({ wavt: 'transcripts', nonce: 'n1', texts: { A1: 'see u at 8' } })
  })

  test('ignores anything that is not an ask, its own answers included', async () => {
    expect(await answer(null)).toBeNull()
    expect(await answer('transcripts?')).toBeNull()
    expect(await answer({ wavt: 'transcripts', nonce: 'n1', texts: {} })).toBeNull()
    expect(await answer({ wavt: 'transcripts?', items: [] })).toBeNull()
  })

  test('skips malformed items rather than refusing the ask', async () => {
    await store.set('A1', AUDIO, 'one')
    const reply = await answer({
      wavt: 'transcripts?',
      nonce: 'n1',
      items: [null, { id: 1, filehash: AUDIO }, { id: 'A1', filehash: AUDIO }],
    })
    expect(reply?.texts).toEqual({ A1: 'one' })
  })

  // An extension reloaded under a live page throws on every storage call. The
  // asker still gets an answer, so it doesn't sit out its timeout.
  test('answers empty when storage is unreachable', async () => {
    ;(globalThis as { chrome?: unknown }).chrome = {
      storage: { local: { get: async () => Promise.reject(new Error('Extension context invalidated.')) } },
    }
    const reply = await answer({ wavt: 'transcripts?', nonce: 'n1', items: [{ id: 'A1', filehash: AUDIO }] })
    expect(reply).toEqual({ wavt: 'transcripts', nonce: 'n1', texts: {} })
  })
})

describe('startBridge', () => {
  test('marks the page so an asker knows to ask', () => {
    document.documentElement.removeAttribute(BRIDGE_ATTR)
    startBridge(window)
    expect(document.documentElement.getAttribute(BRIDGE_ATTR)).toBe('1')
  })
})
