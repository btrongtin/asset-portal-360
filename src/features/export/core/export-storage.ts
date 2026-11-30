import type { CreateExportRequest } from '@/domain/export'
import { type KeyValueStorage, readJson, writeJson } from '@/shared/lib/storage'

/** The export the tray follows, kept so it survives a reload. */
export interface ActiveExport {
  exportId: string
  /** Kept to create a new job with the same choices when packaging fails. */
  request: CreateExportRequest
  /** A download was running when the page closed (it restarts from byte 0 after a reload). */
  downloading: boolean
}

const KEY = 'portal:active-export'

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isActiveExport(value: unknown): value is ActiveExport {
  if (typeof value !== 'object' || value === null) return false
  const { exportId, request, downloading } = value as Record<string, unknown>
  if (typeof exportId !== 'string' || typeof downloading !== 'boolean') return false
  if (typeof request !== 'object' || request === null) return false
  const { productId, variantIds, preset } = request as Record<string, unknown>
  return typeof productId === 'string' && isStringArray(variantIds) && typeof preset === 'string'
}

export function saveActiveExport(storage: KeyValueStorage, entry: ActiveExport): void {
  writeJson(storage, KEY, entry)
}

/** The saved export, or null when there is none or the data is not one. */
export function loadActiveExport(storage: KeyValueStorage): ActiveExport | null {
  const value = readJson<unknown>(storage, KEY, null)
  return isActiveExport(value) ? value : null
}

export function markDownloading(storage: KeyValueStorage, downloading: boolean): void {
  const entry = loadActiveExport(storage)
  if (entry) saveActiveExport(storage, { ...entry, downloading })
}

export function clearActiveExport(storage: KeyValueStorage): void {
  storage.removeItem(KEY)
}
