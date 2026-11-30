import { afterEach, expect, test, vi } from 'vitest'
import { randomId } from './id'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('returns a v4-shaped uuid', () => {
  expect(randomId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('two ids differ', () => {
  expect(randomId()).not.toBe(randomId())
})

// crypto.randomUUID only exists in secure contexts; a phone opening the dev server
// over http://<lan-ip> has crypto.getRandomValues but not randomUUID.
test('works without crypto.randomUUID', () => {
  const realCrypto = globalThis.crypto
  vi.stubGlobal('crypto', { getRandomValues: (array: Uint8Array<ArrayBuffer>) => realCrypto.getRandomValues(array) })
  expect(randomId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})
