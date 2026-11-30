import { type QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import type { ConnectivityMonitor } from '@/shared/connectivity/connectivity'
import { ConnectivityProvider } from '@/shared/connectivity/ConnectivityProvider'
import { DemoContext } from '@/features/demo-controls/demo-context'
import type { MockHandles } from '@/mocks/network'
import { createQueryClient } from './query-client'

interface ProvidersProps {
  children: ReactNode
  client?: QueryClient
  /** Defaults to the browser's own online state. */
  connectivity?: ConnectivityMonitor
  /** The running mock's handles, for the Demo controls panel (absent with a real API). */
  demo?: MockHandles
}

export function Providers({ children, client, connectivity, demo }: ProvidersProps) {
  const [queryClient] = useState(() => client ?? createQueryClient())
  const tree = (
    <DemoContext.Provider value={demo ?? null}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DemoContext.Provider>
  )
  return connectivity ? <ConnectivityProvider monitor={connectivity}>{tree}</ConnectivityProvider> : tree
}
