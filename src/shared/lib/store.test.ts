import { expect, test, vi } from 'vitest'
import { createStore } from './store'

test('get returns the initial value and set replaces it', () => {
  const store = createStore({ count: 1 })
  store.set({ count: 2 })
  expect(store.get()).toEqual({ count: 2 })
})

test('set accepts an updater that receives the previous value', () => {
  const store = createStore(1)
  store.set((prev) => prev + 10)
  expect(store.get()).toBe(11)
})

test('subscribers hear about changes until they unsubscribe', () => {
  const store = createStore(0)
  const listener = vi.fn()
  const unsubscribe = store.subscribe(listener)

  store.set(1)
  expect(listener).toHaveBeenCalledTimes(1)

  unsubscribe()
  store.set(2)
  expect(listener).toHaveBeenCalledTimes(1)
})

test('setting the same value does not notify', () => {
  const store = createStore('a')
  const listener = vi.fn()
  store.subscribe(listener)
  store.set('a')
  expect(listener).not.toHaveBeenCalled()
})
