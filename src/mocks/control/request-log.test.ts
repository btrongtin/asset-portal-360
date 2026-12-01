import { expect, test } from 'vitest'
import { createRequestLog, REQUEST_LOG_LIMIT, type RequestLogEntry } from './request-log'

const entry = (url: string): Omit<RequestLogEntry, 'id'> => ({
  time: 0,
  method: 'GET',
  url,
  status: 200,
  range: null,
  ifRange: null,
  bytes: 0,
})

test('lists the newest request first', () => {
  const log = createRequestLog()
  log.add(entry('/a'))
  log.add(entry('/b'))
  expect(log.entries.get().map((e) => e.url)).toEqual(['/b', '/a'])
})

test(`keeps only the latest ${REQUEST_LOG_LIMIT} entries`, () => {
  const log = createRequestLog()
  for (let i = 0; i < REQUEST_LOG_LIMIT + 5; i++) log.add(entry(`/r${i}`))
  const urls = log.entries.get().map((e) => e.url)
  expect(urls).toHaveLength(REQUEST_LOG_LIMIT)
  expect(urls[0]).toBe(`/r${REQUEST_LOG_LIMIT + 4}`)
  expect(urls.at(-1)).toBe('/r5')
})

test('updateBytes changes only the matching entry', () => {
  const log = createRequestLog()
  const first = log.add(entry('/a'))
  const second = log.add(entry('/b'))
  log.updateBytes(first, 4096)
  const byId = new Map(log.entries.get().map((e) => [e.id, e.bytes]))
  expect(byId.get(first)).toBe(4096)
  expect(byId.get(second)).toBe(0)
})

test('updateBytes on an entry that was dropped is ignored', () => {
  const log = createRequestLog()
  const old = log.add(entry('/old'))
  for (let i = 0; i < REQUEST_LOG_LIMIT; i++) log.add(entry(`/r${i}`))
  const before = log.entries.get()
  log.updateBytes(old, 99)
  expect(log.entries.get()).toBe(before)
})

test('ids are unique and clear empties the log', () => {
  const log = createRequestLog()
  const a = log.add(entry('/a'))
  log.clear()
  const b = log.add(entry('/b'))
  expect(b).not.toBe(a)
  expect(log.entries.get().map((e) => e.url)).toEqual(['/b'])
  log.clear()
  expect(log.entries.get()).toEqual([])
})
