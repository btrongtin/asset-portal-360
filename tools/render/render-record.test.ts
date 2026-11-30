import { describe, expect, test } from 'vitest'
import { commonSettings, framesToRender, recordKey, type RenderRecord } from './render-record.ts'

const FINAL = { samples: 256, mode: 'pathtrace' } as const
const PREVIEW = { samples: 16, mode: 'pathtrace' } as const

describe('framesToRender', () => {
  const onDisk = () => true

  test('skips frames on disk that were rendered with the same settings', () => {
    const record: RenderRecord = { [recordKey('stone', 0)]: FINAL, [recordKey('stone', 1)]: FINAL }
    expect(framesToRender([0, 1], 'stone', FINAL, record, { force: false, onDisk })).toEqual([])
  })

  test('re-renders frames rendered with other settings', () => {
    const record: RenderRecord = { [recordKey('stone', 0)]: PREVIEW, [recordKey('stone', 1)]: FINAL }
    expect(framesToRender([0, 1], 'stone', FINAL, record, { force: false, onDisk })).toEqual([0])
  })

  test('re-renders files with no record, e.g. left half-written by an interrupted run', () => {
    expect(framesToRender([0, 1], 'stone', FINAL, {}, { force: false, onDisk })).toEqual([0, 1])
  })

  test('renders frames missing on disk even if they are recorded', () => {
    const record: RenderRecord = { [recordKey('fjord', 4)]: FINAL }
    expect(framesToRender([4], 'fjord', FINAL, record, { force: false, onDisk: () => false })).toEqual([4])
  })

  test('--force renders everything requested', () => {
    const record: RenderRecord = { [recordKey('stone', 0)]: FINAL }
    expect(framesToRender([0], 'stone', FINAL, record, { force: true, onDisk })).toEqual([0])
  })
})

describe('commonSettings', () => {
  const keys = [recordKey('stone', 0), recordKey('fjord', 0)]

  test('returns the settings every frame shares', () => {
    expect(commonSettings({ [keys[0]]: FINAL, [keys[1]]: FINAL }, keys)).toEqual(FINAL)
  })

  test('returns null when frames were rendered with different settings', () => {
    expect(commonSettings({ [keys[0]]: FINAL, [keys[1]]: PREVIEW }, keys)).toBeNull()
  })

  test('returns null when a frame has no record', () => {
    expect(commonSettings({ [keys[0]]: FINAL }, keys)).toBeNull()
  })
})
