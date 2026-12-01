import { expect, test } from 'vitest'
import { BLOB_COMPACT_BYTES, createBlobBuilder } from './downloader'

const chunk = (length: number, fill: number) => new Uint8Array(length).fill(fill)

test('holds the bytes in order', async () => {
  const builder = createBlobBuilder()
  builder.append(chunk(3, 1))
  builder.append(chunk(2, 2))
  expect(builder.size).toBe(5)
  expect([...new Uint8Array(await builder.toBlob().arrayBuffer())]).toEqual([1, 1, 1, 2, 2])
})

test(`folds the chunks into one Blob every ${BLOB_COMPACT_BYTES / 1024 / 1024} MB`, async () => {
  const builder = createBlobBuilder()
  const step = 1024 * 1024
  for (let i = 0; i < 8; i++) builder.append(chunk(step, i))
  expect(builder.pendingBytes).toBe(0)
  builder.append(chunk(10, 9))
  expect(builder.pendingBytes).toBe(10)
  expect(builder.size).toBe(8 * step + 10)
  const bytes = new Uint8Array(await builder.toBlob().arrayBuffer())
  expect(bytes[0]).toBe(0)
  expect(bytes[8 * step - 1]).toBe(7)
  expect(bytes[8 * step]).toBe(9)
})

test('reset drops everything and toBlob carries the type', async () => {
  const builder = createBlobBuilder()
  builder.append(chunk(4, 1))
  builder.reset()
  builder.append(chunk(1, 5))
  const blob = builder.toBlob('application/zip')
  expect(blob.type).toBe('application/zip')
  expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([5])
})
