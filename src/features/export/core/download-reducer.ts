import { clamp } from '@/shared/lib/math'
import type { RestartReason } from './range'

export type DownloadPhase =
  | 'idle'
  | 'downloading'
  | 'waiting-for-network'
  | 'retrying'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'failed'

/** The client side of a download (tech-decisions R8): bytes received, never data the server owns. */
export interface DownloadState {
  phase: DownloadPhase
  /** Bytes of the file held so far. */
  received: number
  /** File size from Content-Length; null when the server did not send it. */
  total: number | null
  /** Retry number shown while retrying (1-based). */
  attempt: number
  /** Why the last start was from byte 0 instead of where the download stopped. */
  restartReason: RestartReason | 'reloaded' | null
  error: string | null
}

export type DownloadAction =
  | { type: 'started'; total: number | null }
  /** The response headers arrived: Content-Length, or null when the server did not send it. */
  | { type: 'size-known'; total: number | null }
  | { type: 'progress'; received: number }
  | { type: 'interrupted'; online: boolean }
  | { type: 'retry-scheduled'; attempt: number }
  | { type: 'resumed' }
  | { type: 'restarted'; reason: RestartReason | 'reloaded'; total: number | null }
  | { type: 'paused' }
  | { type: 'completed' }
  | { type: 'cancelled' }
  | { type: 'failed'; error: string }

export const initialDownloadState: DownloadState = {
  phase: 'idle',
  received: 0,
  total: null,
  attempt: 0,
  restartReason: null,
  error: null,
}

const FINAL: readonly DownloadPhase[] = ['completed', 'cancelled', 'failed']
const INTERRUPTED: readonly DownloadPhase[] = ['waiting-for-network', 'retrying', 'paused']

function fresh(total: number | null, restartReason: DownloadState['restartReason']): DownloadState {
  return { ...initialDownloadState, phase: 'downloading', total, restartReason }
}

/**
 * Pure download state machine. Progress only moves forward within one transfer
 * (a restart is the one way back to 0), and once a download is completed,
 * cancelled or failed only a new start changes it: not even a late restart.
 */
export function downloadReducer(state: DownloadState, action: DownloadAction): DownloadState {
  if (action.type === 'started') return fresh(action.total, null)
  if (state.phase === 'idle' || FINAL.includes(state.phase)) return state

  switch (action.type) {
    case 'restarted':
      return fresh(action.total, action.reason)
    case 'size-known':
      return { ...state, total: action.total }
    case 'progress':
      if (state.phase !== 'downloading' || action.received <= state.received) return state
      return { ...state, received: action.received }
    case 'interrupted':
      return { ...state, phase: action.online ? 'retrying' : 'waiting-for-network' }
    case 'retry-scheduled':
      return { ...state, phase: 'retrying', attempt: action.attempt }
    case 'resumed':
      return INTERRUPTED.includes(state.phase) ? { ...state, phase: 'downloading' } : state
    case 'paused':
      return { ...state, phase: 'paused' }
    case 'completed':
      return { ...state, phase: 'completed' }
    case 'cancelled':
      return { ...state, phase: 'cancelled' }
    case 'failed':
      return { ...state, phase: 'failed', error: action.error }
  }
}

/** Share of the file received, 0–1; null when the size is unknown (indeterminate). */
export function selectProgress(state: DownloadState): number | null {
  if (state.total === null) return null
  if (state.total === 0) return 1
  return clamp(state.received / state.total, 0, 1)
}
