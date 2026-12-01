import { createContext, useContext } from 'react'
import type { MockHandles } from '@/mocks/network'

/** The running mock's Demo controls and request log; null when the app talks to a real API. */
export const DemoContext = createContext<MockHandles | null>(null)

export function useDemo(): MockHandles | null {
  return useContext(DemoContext)
}
