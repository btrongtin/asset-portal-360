/** A row of the app's request log, as text. */
export interface FileRequest {
  status: string
  range: string
}

/**
 * Why a take does not show what the video will claim ("resumes from N%, not from zero", a 206 in
 * the log), or null when it does. The recorder refuses such a take instead of captioning it.
 */
export function resumeProblem(newest: FileRequest | undefined, lowestAfterRestore: number, lostAt: number): string | null {
  if (!newest) return 'the request log shows no file request'
  if (newest.status.trim() !== '206') return `the last file request answered ${newest.status.trim()}, not 206`
  if (!/^bytes=\d+-/.test(newest.range.trim())) return 'the last file request sent no Range header'
  if (lowestAfterRestore < lostAt) {
    return `the download fell back to ${lowestAfterRestore}% after the network came back (lost at ${lostAt}%)`
  }
  return null
}
