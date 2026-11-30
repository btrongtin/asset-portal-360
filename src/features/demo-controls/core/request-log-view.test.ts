import { expect, test } from 'vitest'
import { shortUrl, statusLabel, statusTone } from './request-log-view'

test.each([
  ['/api/exports/3f2a9c1e-7b4d-4e8a-9f10-2b3c4d5e6f70/file', '/api/exports/3f2a9c1e…/file'],
  ['/api/exports/estimate?productId=wrenmoor-sofa&variantIds=stone&preset=web-800', '/api/exports/estimate?…'],
  ['/assets/wrenmoor-sofa/stone/800/frame-09.webp', 'stone/800/frame-09.webp'],
  ['/api/products/wrenmoor-sofa', '/api/products/wrenmoor-sofa'],
])('shortUrl(%s) is %s', (url, short) => {
  expect(shortUrl(url)).toBe(short)
})

test('status labels and tones', () => {
  expect(statusLabel(206)).toBe('206')
  expect(statusLabel('network-error')).toBe('Network error')
  expect(statusTone(200)).toBe('success')
  expect(statusTone(206)).toBe('success')
  expect(statusTone(304)).toBe('neutral')
  expect(statusTone(409)).toBe('error')
  expect(statusTone(500)).toBe('error')
  expect(statusTone('network-error')).toBe('error')
})
