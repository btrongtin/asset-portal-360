import type { ReactNode } from 'react'
import type { ConnectivityMonitor } from './connectivity'
import { ConnectivityContext } from './connectivity-context'

/** The app's connectivity: the browser's, plus the simulated outage when the mock API runs (see main.tsx). */
export function ConnectivityProvider({ monitor, children }: { monitor: ConnectivityMonitor; children: ReactNode }) {
  return <ConnectivityContext.Provider value={monitor}>{children}</ConnectivityContext.Provider>
}
