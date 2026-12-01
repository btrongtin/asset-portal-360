import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

interface HeaderRule {
  source: string
  headers: { key: string; value: string }[]
}

const config = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as {
  headers: HeaderRule[]
}

/**
 * The Cache-Control Vercel sends for `path`. Sources here are plain regex groups (no `:name`
 * parameters), which path-to-regexp matches as the same regular expression, anchored.
 */
function cacheControl(path: string): string | undefined {
  let value: string | undefined
  for (const rule of config.headers) {
    expect(rule.source).not.toMatch(/:\w/)
    if (!new RegExp(`^${rule.source}$`).test(path)) continue
    value = rule.headers.find((header) => header.key.toLowerCase() === 'cache-control')?.value ?? value
  }
  return value
}

test('the hashed build output is cached for a year', () => {
  for (const path of ['/assets/index-Z3RpH8sM.js', '/assets/index-0gSgUd16.css', '/assets/geist-latin-wght-normal-BgDaEnEv.woff2']) {
    expect(cacheControl(path)).toBe('public, max-age=31536000, immutable')
  }
})

test('frames keep the default revalidation, so a reload under throttling shows the preload and a re-render is picked up', () => {
  for (const path of ['/assets/wrenmoor-sofa/stone/800/frame-00.webp', '/assets/wrenmoor-sofa/fjord/1600/frame-71.webp']) {
    expect(cacheControl(path)).toBeUndefined()
  }
})
