import { describe, expect, test } from 'vitest'
import {
  type DownloadAction,
  type DownloadState,
  downloadReducer,
  initialDownloadState,
  selectProgress,
} from './download-reducer'

const run = (actions: DownloadAction[], from: DownloadState = initialDownloadState) => actions.reduce(downloadReducer, from)

test('starts idle with nothing received', () => {
  expect(initialDownloadState).toEqual({
    phase: 'idle',
    received: 0,
    total: null,
    attempt: 0,
    restartReason: null,
    error: null,
  })
})

test('started then progress tracks the bytes received', () => {
  const state = run([{ type: 'started', total: 1000 }, { type: 'progress', received: 400 }])
  expect(state).toMatchObject({ phase: 'downloading', received: 400, total: 1000 })
  expect(selectProgress(state)).toBe(0.4)
})

test('progress never exceeds 100%', () => {
  const state = run([{ type: 'started', total: 1000 }, { type: 'progress', received: 1500 }])
  expect(selectProgress(state)).toBe(1)
})

test('progress never moves backwards except on restart', () => {
  const ahead = run([{ type: 'started', total: 1000 }, { type: 'progress', received: 600 }, { type: 'progress', received: 300 }])
  expect(ahead.received).toBe(600)

  const restarted = run([{ type: 'restarted', reason: 'file-changed', total: 1200 }], ahead)
  expect(restarted).toMatchObject({ phase: 'downloading', received: 0, total: 1200, restartReason: 'file-changed' })
  expect(run([{ type: 'progress', received: 100 }], restarted).received).toBe(100)
})

test('unknown total yields indeterminate progress', () => {
  const state = run([{ type: 'started', total: null }, { type: 'progress', received: 5000 }])
  expect(state.received).toBe(5000)
  expect(selectProgress(state)).toBeNull()
})

test('a zero-byte file reads as complete, not NaN', () => {
  expect(selectProgress(run([{ type: 'started', total: 0 }]))).toBe(1)
})

describe('interruptions', () => {
  const midway = run([{ type: 'started', total: 1000 }, { type: 'progress', received: 630 }])

  test('interrupted offline → waiting-for-network; online → retrying', () => {
    expect(run([{ type: 'interrupted', online: false }], midway)).toMatchObject({
      phase: 'waiting-for-network',
      received: 630,
    })
    expect(run([{ type: 'interrupted', online: true }], midway)).toMatchObject({ phase: 'retrying', received: 630 })
  })

  test('a scheduled retry shows its attempt number', () => {
    const state = run([{ type: 'interrupted', online: true }, { type: 'retry-scheduled', attempt: 2 }], midway)
    expect(state).toMatchObject({ phase: 'retrying', attempt: 2 })
  })

  test('resumed goes back to downloading and keeps the bytes', () => {
    const state = run([{ type: 'interrupted', online: false }, { type: 'resumed' }], midway)
    expect(state).toMatchObject({ phase: 'downloading', received: 630 })
  })

  test('a progress event while interrupted is ignored', () => {
    const state = run([{ type: 'interrupted', online: false }, { type: 'progress', received: 700 }], midway)
    expect(state).toMatchObject({ phase: 'waiting-for-network', received: 630 })
  })

  test('paused after the last retry, resumed on demand', () => {
    const paused = run([{ type: 'interrupted', online: true }, { type: 'paused' }], midway)
    expect(paused).toMatchObject({ phase: 'paused', received: 630 })
    expect(run([{ type: 'resumed' }], paused).phase).toBe('downloading')
  })

  test('a new download clears the previous restart reason', () => {
    const state = run([{ type: 'restarted', reason: 'reloaded', total: 1000 }, { type: 'completed' }, { type: 'started', total: 1000 }])
    expect(state).toMatchObject({ phase: 'downloading', restartReason: null, received: 0 })
  })
})

describe('final states', () => {
  test('events after cancelled are ignored', () => {
    const cancelled = run([{ type: 'started', total: 1000 }, { type: 'progress', received: 100 }, { type: 'cancelled' }])
    expect(cancelled.phase).toBe('cancelled')
    for (const action of [
      { type: 'progress', received: 500 },
      { type: 'interrupted', online: false },
      { type: 'retry-scheduled', attempt: 1 },
      { type: 'resumed' },
      { type: 'paused' },
      { type: 'completed' },
      { type: 'failed', error: 'x' },
    ] satisfies DownloadAction[]) {
      expect(downloadReducer(cancelled, action)).toBe(cancelled)
    }
  })

  test('completed is final until a new download starts', () => {
    const done = run([{ type: 'started', total: 10 }, { type: 'progress', received: 10 }, { type: 'completed' }])
    expect(done.phase).toBe('completed')
    expect(downloadReducer(done, { type: 'interrupted', online: false })).toBe(done)
    expect(downloadReducer(done, { type: 'cancelled' })).toBe(done)
  })

  test('failed keeps the error', () => {
    const state = run([{ type: 'started', total: 10 }, { type: 'failed', error: 'The export is no longer available.' }])
    expect(state).toMatchObject({ phase: 'failed', error: 'The export is no longer available.' })
  })

  test('a restart reported after the download ended changes nothing', () => {
    const restart = { type: 'restarted', reason: 'range-not-supported', total: null } satisfies DownloadAction
    for (const end of [{ type: 'cancelled' }, { type: 'completed' }, { type: 'failed', error: 'x' }] satisfies DownloadAction[]) {
      const ended = run([{ type: 'started', total: 10 }, end])
      expect(downloadReducer(ended, restart)).toBe(ended)
    }
    expect(downloadReducer(initialDownloadState, restart)).toBe(initialDownloadState)
  })

  test('nothing but a start happens before the download starts', () => {
    expect(downloadReducer(initialDownloadState, { type: 'progress', received: 5 })).toBe(initialDownloadState)
    expect(downloadReducer(initialDownloadState, { type: 'completed' })).toBe(initialDownloadState)
  })
})

test('the size becomes known when the response arrives', () => {
  const state = run([{ type: 'started', total: null }, { type: 'size-known', total: 2000 }, { type: 'progress', received: 500 }])
  expect(state).toMatchObject({ phase: 'downloading', total: 2000, received: 500 })
  expect(selectProgress(state)).toBe(0.25)
  expect(downloadReducer(initialDownloadState, { type: 'size-known', total: 5 })).toBe(initialDownloadState)
})
