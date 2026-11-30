/**
 * Whether the app can reach the network. Download logic reads this instead of
 * navigator.onLine, so the Demo controls (and tests) can take the network away:
 * the mock server lives in the page, so a real offline never breaks its downloads.
 */
export interface ConnectivityMonitor {
  isOnline(): boolean
  /** Called with the new state each time it changes. */
  subscribe(listener: (online: boolean) => void): () => void
}

type OnlineTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'> & {
  navigator: { onLine: boolean }
}

/** The browser's own online/offline state. */
export function createBrowserConnectivity(target: OnlineTarget): ConnectivityMonitor {
  return {
    isOnline: () => target.navigator.onLine,
    subscribe(listener) {
      const onOnline = () => listener(true)
      const onOffline = () => listener(false)
      target.addEventListener('online', onOnline)
      target.addEventListener('offline', onOffline)
      return () => {
        target.removeEventListener('online', onOnline)
        target.removeEventListener('offline', onOffline)
      }
    },
  }
}

/** Offline while `base` is offline or a simulated outage is on. */
export function withSimulatedOutage(
  base: ConnectivityMonitor,
  outage: { get(): { down: boolean }; subscribe(listener: () => void): () => void },
): ConnectivityMonitor {
  const isOnline = () => base.isOnline() && !outage.get().down

  return {
    isOnline,
    subscribe(listener) {
      let last = isOnline()
      const check = () => {
        const now = isOnline()
        if (now === last) return
        last = now
        listener(now)
      }
      const stopBase = base.subscribe(check)
      const stopOutage = outage.subscribe(check)
      return () => {
        stopBase()
        stopOutage()
      }
    },
  }
}
