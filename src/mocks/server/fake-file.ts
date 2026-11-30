/** Size of one demo "PNG original": 144 images ≈ 80.6 MB. */
export const PRINT_BYTES_PER_IMAGE = 560_000

/** 32-bit FNV-1a hash, used to turn a job id into a seed. */
export function seedFromString(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** murmur3's 32-bit finaliser: spreads every input bit over the output. */
function mix(seed: number, block: number): number {
  let h = (seed ^ Math.imul(block, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/**
 * Pseudo-random bytes where byte `i` depends only on `(seed, i)`, so any slice
 * can be produced on its own and a resumed download joins up exactly.
 */
export function fakeBytes(seed: number, start: number, length: number): Uint8Array {
  const out = new Uint8Array(length)
  let block = -1
  let word = 0
  for (let i = 0; i < length; i++) {
    const offset = start + i
    const wanted = Math.floor(offset / 4)
    if (wanted !== block) {
      block = wanted
      word = mix(seed, block)
    }
    out[i] = (word >>> ((offset % 4) * 8)) & 0xff
  }
  return out
}
