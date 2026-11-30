import { describe, expect, test } from 'vitest'
import { classifyResumeResponse, parseContentRange, resumeHeaders } from './range'

describe('parseContentRange', () => {
  test('reads start, end and total', () => {
    expect(parseContentRange('bytes 500-999/1000')).toEqual({ start: 500, end: 999, total: 1000 })
  })

  test.each([null, '', 'bytes */1000', 'bytes 500-999/*', 'items 0-1/2', 'bytes 900-100/1000', 'bytes 0-1000/1000'])(
    'rejects %s',
    (header) => {
      expect(parseContentRange(header)).toBeNull()
    },
  )
})

test('resumeHeaders asks for the rest of the same version', () => {
  expect(resumeHeaders(500, '"a"')).toEqual({ Range: 'bytes=500-', 'If-Range': '"a"' })
})

describe('classifyResumeResponse', () => {
  const expected = { from: 500, etag: '"a"' }

  test('206 from the expected byte appends', () => {
    expect(classifyResumeResponse({ status: 206, contentRange: 'bytes 500-999/1000', etag: '"a"' }, expected)).toEqual({
      kind: 'append',
    })
  })

  test('206 from another byte restarts', () => {
    expect(classifyResumeResponse({ status: 206, contentRange: 'bytes 400-999/1000', etag: '"a"' }, expected)).toEqual({
      kind: 'restart',
      reason: 'range-not-supported',
    })
  })

  test('206 without a readable Content-Range restarts', () => {
    expect(classifyResumeResponse({ status: 206, contentRange: null, etag: '"a"' }, expected)).toEqual({
      kind: 'restart',
      reason: 'range-not-supported',
    })
  })

  test('206 of another version restarts as a changed file', () => {
    expect(classifyResumeResponse({ status: 206, contentRange: 'bytes 500-999/1000', etag: '"b"' }, expected)).toEqual({
      kind: 'restart',
      reason: 'file-changed',
    })
  })

  test('200 with the same ETag means the server ignored Range', () => {
    expect(classifyResumeResponse({ status: 200, contentRange: null, etag: '"a"' }, expected)).toEqual({
      kind: 'restart',
      reason: 'range-not-supported',
    })
  })

  test('200 with a new ETag means the file changed', () => {
    expect(classifyResumeResponse({ status: 200, contentRange: null, etag: '"b"' }, expected)).toEqual({
      kind: 'restart',
      reason: 'file-changed',
    })
  })

  test('200 without an ETag cannot tell, so the server did not resume', () => {
    expect(classifyResumeResponse({ status: 200, contentRange: null, etag: null }, expected)).toEqual({
      kind: 'restart',
      reason: 'range-not-supported',
    })
  })
})
