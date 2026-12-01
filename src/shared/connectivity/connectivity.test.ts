import { expect, test } from 'vitest'
import { createStore } from '@/shared/lib/store'
import { createBrowserConnectivity, withSimulatedOutage, type ConnectivityMonitor } from './connectivity'

/** A window stand-in whose online state the test flips. */
function fakeWindow(online: boolean) {
  const target = new EventTarget()
  const navigator = { onLine: online }
  const set = (next: boolean) => {
    navigator.onLine = next
    target.dispatchEvent(new Event(next ? 'online' : 'offline'))
  }
  return { win: Object.assign(target, { navigator }), set }
}

function fakeMonitor(initial: boolean) {
  const state = createStore(initial)
  const monitor: ConnectivityMonitor = {
    isOnline: state.get,
    subscribe: (listener) => state.subscribe(() => listener(state.get())),
  }
  return { monitor, set: state.set }
}

test('the browser monitor follows navigator.onLine and its events', () => {
  const { win, set } = fakeWindow(true)
  const monitor = createBrowserConnectivity(win)
  const heard: boolean[] = []
  const unsubscribe = monitor.subscribe((online) => heard.push(online))

  expect(monitor.isOnline()).toBe(true)
  set(false)
  expect(monitor.isOnline()).toBe(false)
  set(true)
  unsubscribe()
  set(false)
  expect(heard).toEqual([false, true])
})

test('simulated outage forces offline and notifies', () => {
  const base = fakeMonitor(true)
  const outage = createStore({ down: false })
  const monitor = withSimulatedOutage(base.monitor, outage)
  const heard: boolean[] = []
  monitor.subscribe((online) => heard.push(online))

  outage.set({ down: true })
  expect(monitor.isOnline()).toBe(false)
  outage.set({ down: false })
  expect(monitor.isOnline()).toBe(true)
  expect(heard).toEqual([false, true])
})

test('a real offline also counts, and only changes are reported', () => {
  const base = fakeMonitor(true)
  const outage = createStore({ down: false })
  const monitor = withSimulatedOutage(base.monitor, outage)
  const heard: boolean[] = []
  monitor.subscribe((online) => heard.push(online))

  outage.set({ down: true })
  // Already offline: the browser going offline too changes nothing.
  base.set(false)
  outage.set({ down: false })
  expect(monitor.isOnline()).toBe(false)
  base.set(true)
  expect(heard).toEqual([false, true])
})

test('unsubscribing stops both sources', () => {
  const base = fakeMonitor(true)
  const outage = createStore({ down: false })
  const heard: boolean[] = []
  const unsubscribe = withSimulatedOutage(base.monitor, outage).subscribe((online) => heard.push(online))
  unsubscribe()
  outage.set({ down: true })
  base.set(false)
  expect(heard).toEqual([])
})
