import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/globals.css'
import { App } from '@/app/App'
import { Providers } from '@/app/providers'
import { startMockNetwork } from '@/mocks/network'
import { createBrowserConnectivity, withSimulatedOutage } from '@/shared/connectivity/connectivity'

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root not found')

// The mock API must intercept fetch before the first query runs.
const mock = await startMockNetwork()
// "Drop network" in the Demo controls counts as offline, like a real one.
const connectivity = withSimulatedOutage(createBrowserConnectivity(window), mock.control.network)

createRoot(root).render(
  <StrictMode>
    <Providers connectivity={connectivity} demo={mock}>
      <App />
    </Providers>
  </StrictMode>,
)
