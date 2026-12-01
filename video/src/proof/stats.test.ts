import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LINKS, STATS } from './stats.ts'

const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8')

describe('proof stats', () => {
  it('quotes the test counts the README states, in its summary and in its testing table', () => {
    expect(readme).toContain(`${STATS.unitTests} unit tests and ${STATS.e2eTests} end-to-end tests`)
    expect(readme).toContain(`| ${STATS.unitTests} tests for the app`)
    expect(readme).toContain(`| ${STATS.e2eTests} tests on desktop Chrome`)
  })

  it('quotes the Lighthouse scores the README states', () => {
    const { performance, accessibility, bestPractices } = STATS.lighthouse
    expect(readme).toContain(`Performance ${performance}`)
    expect(readme).toContain(`Accessibility ${accessibility}`)
    expect(readme).toContain(`Best Practices ${bestPractices}`)
  })

  it('links to the live demo and the repository the README names', () => {
    expect(readme).toContain(LINKS.demo)
    expect(readme).toContain(LINKS.repo)
  })
})
