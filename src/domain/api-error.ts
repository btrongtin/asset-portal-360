/** The `error` payload of every non-2xx API response: `{ error: { code, message, stage? } }`. */
export interface ApiErrorBody {
  code: string
  message: string
  /** Set on export errors so the UI can say which step failed and what to do next. */
  stage?: 'packaging' | 'download'
}
