/**
 * Separates the sofa's fabric from its wooden frame in the diffuse atlas.
 * Measured on Sofa_01_diff_2k.jpg: fabric sits at luminance 0.25–0.65 with
 * saturation < 0.3; the dark wood sits below 0.1 luminance with saturation > 0.7.
 * All values are sRGB in 0..1.
 */
import { clamp, lerp, smoothstep } from '../../src/shared/lib/math.ts'
import type { Rgb } from './variants.ts'

/** Average luminance of the fabric in the source texture; maps to `tint` exactly. */
const FABRIC_REFERENCE_LUM = 0.53

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b)
  return max === 0 ? 0 : (max - Math.min(r, g, b)) / max
}

/** 0..1: how confidently this pixel belongs to the fabric. */
export function fabricWeight(r: number, g: number, b: number): number {
  const bright = smoothstep(0.12, 0.28, luminance(r, g, b))
  const neutral = 1 - smoothstep(0.35, 0.6, saturation(r, g, b))
  return bright * neutral
}

/** Recolours a pixel towards `tint`, keeping the fabric's shading, blended by `weight`. */
export function tintPixel(rgb: Rgb, weight: number, tint: Rgb): Rgb {
  if (weight === 0) return rgb
  const shade = luminance(...rgb) / FABRIC_REFERENCE_LUM
  const mix = (i: 0 | 1 | 2) => lerp(rgb[i], clamp(shade * tint[i], 0, 1), weight)
  return [mix(0), mix(1), mix(2)]
}
