import { mergeConfig } from 'vite'
import { defineConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// The framework-agnostic logic and the mock server: the parts the unit tests own.
const COVERED = ['src/**/core/**/*.ts', 'src/shared/**/*.{ts,tsx}', 'src/mocks/server/**/*.ts']

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'node',
      include: ['src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts', 'video/**/*.test.ts'],
      coverage: {
        provider: 'v8',
        include: COVERED,
        exclude: ['**/*.test.{ts,tsx}'],
        reporter: ['text', 'json-summary'],
        // `npm run test:coverage` (and CI) fail when a covered folder drops below 90% of lines.
        thresholds: Object.fromEntries(COVERED.map((glob) => [glob, { lines: 90 }])),
      },
    },
  }),
)
