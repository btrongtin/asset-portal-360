/** What the proof card claims. stats.test.ts keeps it in step with the README, the source of truth. */
export const STATS = {
  unitTests: 476,
  e2eTests: 48,
  lighthouse: { performance: 98, accessibility: 100, bestPractices: 100 },
} as const

export const LINKS = {
  demo: 'https://asset-portal-360.vercel.app/',
  repo: 'https://github.com/btrongtin/asset-portal-360',
} as const

/** As the app header credits it. */
export const AUTHOR = 'TinBui'
