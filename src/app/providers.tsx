import { type QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import type { ConnectivityMonitor } from '@/shared/connectivity/connectivity'
import { ConnectivityProvider } from '@/shared/connectivity/ConnectivityProvider'
import { createQueryClient } from './query-client'

interface ProvidersProps {
  children: ReactNode
  client?: QueryClient
  /** Defaults to the browser's own online state. */
  connectivity?: ConnectivityMonitor
}

export function Providers({ children, client, connectivity }: ProvidersProps) {
  const [queryClient] = useState(() => client ?? createQueryClient())
  const tree = <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return connectivity ? <ConnectivityProvider monitor={connectivity}>{tree}</ConnectivityProvider> : tree
}
