import { createContext, useContext } from 'react'
import { type ConnectivityMonitor, createBrowserConnectivity } from './connectivity'

export const ConnectivityContext = createContext<ConnectivityMonitor | null>(null)

let browserMonitor: ConnectivityMonitor | null = null

/** The provided monitor, or the browser's own when no ConnectivityProvider wraps the tree. */
export function useConnectivity(): ConnectivityMonitor {
  const provided = useContext(ConnectivityContext)
  if (provided) return provided
  browserMonitor ??= createBrowserConnectivity(window)
  return browserMonitor
}
