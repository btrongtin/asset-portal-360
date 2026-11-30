/** Long enough for the browser to start saving before the object URL goes away. */
const REVOKE_AFTER_MS = 10_000

/** Hands a downloaded Blob to the browser's own save flow under `fileName`. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
}
