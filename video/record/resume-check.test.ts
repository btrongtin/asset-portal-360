import { describe, expect, it } from 'vitest'
import { resumeProblem } from './resume-check.ts'

describe('resumeProblem', () => {
  const resumed = { status: '206', range: 'bytes=7471104-' }

  it('accepts a take where the last file request resumed with a Range and the bar never went back', () => {
    expect(resumeProblem(resumed, 64, 64)).toBeNull()
  })

  it('rejects a take where the download started over with a 200', () => {
    expect(resumeProblem({ status: '200', range: '' }, 0, 64)).toMatch(/200, not 206/)
  })

  it('rejects a 206 that was not asked for with a Range', () => {
    expect(resumeProblem({ status: '206', range: '' }, 64, 64)).toMatch(/Range/)
  })

  it('rejects a take where the bar fell back below where the connection was lost', () => {
    expect(resumeProblem(resumed, 12, 64)).toMatch(/12%/)
  })

  it('rejects a take with no file request in the log', () => {
    expect(resumeProblem(undefined, 64, 64)).toMatch(/no file request/)
  })
})
