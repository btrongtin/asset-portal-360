import { expect, test } from 'vitest'
import { frameAssetPath } from './frame-size'

test('frame files are named with a two-digit frame number', () => {
  expect(frameAssetPath('wrenmoor-sofa', 'fjord', '1600', 7)).toBe('wrenmoor-sofa/fjord/1600/frame-07.webp')
  expect(frameAssetPath('wrenmoor-sofa', 'stone', '800', 71)).toBe('wrenmoor-sofa/stone/800/frame-71.webp')
})
