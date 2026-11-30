import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/globals.css'
import { App } from '@/app/App'
import { Providers } from '@/app/providers'
import { startMockNetwork } from '@/mocks/network'

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root not found')

// The mock API must intercept fetch before the first query runs.
await startMockNetwork()

createRoot(root).render(
  <StrictMode>
    <Providers>
      <App />
    </Providers>
  </StrictMode>,
)
