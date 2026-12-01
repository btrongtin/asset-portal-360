import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { ExportJob } from '@/domain/export'
import type { ConnectivityMonitor } from '@/shared/connectivity/connectivity'
import { useConnectivity } from '@/shared/connectivity/connectivity-context'
import { saveBlob } from '@/shared/lib/save-file'
import { browserStorage } from '@/shared/lib/storage'
import { createStore, type Store } from '@/shared/lib/store'
import { exportFileUrl } from '../api/exports-api'
import { createDownloadManager, type DownloadManager } from '../core/download-manager'
import {
  type DownloadAction,
  type DownloadPhase,
  type DownloadState,
  downloadReducer,
  initialDownloadState,
} from '../core/download-reducer'
import { clearActiveExport, markDownloading } from '../core/export-storage'
import { createSpeedMeter } from '../core/speed-meter'
import type { DownloadSnapshot } from '../core/tray-view'

const IDLE: DownloadSnapshot = { state: initialDownloadState, speed: null, etaSeconds: null }
const IDLE_STORE: Store<DownloadSnapshot> = createStore(IDLE)

/** The phases in which the manager is working (paused waits for the user). */
const ACTIVE_PHASES: readonly DownloadPhase[] = ['downloading', 'waiting-for-network', 'retrying']

/** How often the speed and time left are read again while no bytes arrive. */
const SPEED_REFRESH_MS = 1000

/** Actions after which the bytes no longer flow at the measured pace. */
const BREAKS_PACE: readonly DownloadAction['type'][] = ['started', 'restarted', 'interrupted', 'resumed']

interface DownloadSession {
  store: Store<DownloadSnapshot>
  manager: DownloadManager
  start(reason?: 'reloaded'): void
}

/**
 * One ready export's download: the manager, its reducer state, and the speed and
 * time left measured from the bytes that arrived. Saves the file when it completes.
 */
function createDownloadSession(exportId: string, fileName: string, connectivity: ConnectivityMonitor): DownloadSession {
  const storage = browserStorage()
  const store = createStore(IDLE)
  const meter = createSpeedMeter()

  let refresh: ReturnType<typeof setInterval> | undefined

  /** Speed and time left as of now: read again every second, a stall shows instead of freezing. */
  const publish = (state: DownloadState) => {
    const speed = state.phase === 'downloading' ? meter.bytesPerSecond(performance.now()) : null
    const etaSeconds = speed !== null && state.total !== null ? Math.max(0, state.total - state.received) / speed : null
    store.set({ state, speed, etaSeconds })
    if (state.phase !== 'downloading') {
      clearInterval(refresh)
      refresh = undefined
    } else refresh ??= setInterval(() => publish(store.get().state), SPEED_REFRESH_MS)
  }

  const dispatch = (action: DownloadAction) => {
    const previous = store.get().state
    if (action.type === 'progress') meter.add(Math.max(0, action.received - previous.received), performance.now())
    else if (BREAKS_PACE.includes(action.type)) meter.reset()

    const state = downloadReducer(previous, action)
    publish(state)

    // Side effects follow the state, not the action: a late 'completed' after a cancel changes nothing.
    if (state.phase === 'completed' && previous.phase !== 'completed') {
      const file = manager.takeResult()
      if (file) saveBlob(file, fileName)
      // Done: a reload no longer brings this export back.
      clearActiveExport(storage)
    }
    if (state !== previous && (state.phase === 'cancelled' || state.phase === 'failed')) markDownloading(storage, false)
  }

  const manager = createDownloadManager({ url: exportFileUrl(exportId), connectivity, dispatch })

  return {
    store,
    manager,
    start(reason) {
      if (manager.active) return
      // Remembered so a reload mid-download restarts it (the bytes only live in memory).
      markDownloading(storage, true)
      manager.start()
      if (reason) dispatch({ type: 'restarted', reason, total: null })
    },
  }
}

export interface UseDownloadResult {
  snapshot: DownloadSnapshot
  /** A transfer, a retry wait or a wait for the network is in progress. */
  active: boolean
  start(): void
  resume(): void
  /** Stops the download; false when the file was already complete (nothing left to cancel). */
  cancel(): boolean
}

/**
 * Downloads the active export once its job is ready. With `restartAfterReload`, a
 * download that was running when the page closed starts again from byte 0 with
 * the "restarted" notice: partial bytes do not survive a reload, so no Range is
 * sent from old state. The download is not cancelled on unmount (the tray's owner
 * lives as long as the page); call cancel().
 */
export function useDownload(
  job: ExportJob | undefined,
  { restartAfterReload }: { restartAfterReload: boolean },
): UseDownloadResult {
  const connectivity = useConnectivity()
  const readyId = job?.status === 'ready' ? job.id : null
  const fileName = job?.fileName ?? 'export'

  const session = useMemo(
    () => (readyId === null ? null : createDownloadSession(readyId, fileName, connectivity)),
    [readyId, fileName, connectivity],
  )
  const store = session?.store ?? IDLE_STORE
  const snapshot = useSyncExternalStore(store.subscribe, store.get)
  const { phase } = snapshot.state

  const restarted = useRef(false)
  useEffect(() => {
    if (!session || !restartAfterReload || restarted.current) return
    restarted.current = true
    session.start('reloaded')
  }, [session, restartAfterReload])

  return {
    snapshot,
    active: ACTIVE_PHASES.includes(phase),
    start: () => session?.start(),
    resume: () => session?.manager.resume(),
    cancel: () => {
      // Read the live state: the file may have completed since this render.
      if (session?.store.get().state.phase === 'completed') return false
      session?.manager.cancel()
      return true
    },
  }
}
