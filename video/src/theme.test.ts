import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COLORS, FONTS } from './theme.ts'

const tokens = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8')
const kebab = (key: string) => key.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase()

describe('theme', () => {
  it.each(Object.entries(COLORS))('uses the app token for %s', (key, value) => {
    const match = new RegExp(`--color-${kebab(key)}:\\s*([^;]+);`).exec(tokens)
    expect(match?.[1].trim()).toBe(value)
  })

  it('uses the app fonts', () => {
    expect(tokens).toContain(`--font-body: ${FONTS.body};`)
    expect(tokens).toContain(`--font-figure: ${FONTS.figure};`)
  })
})
