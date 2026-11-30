/** Higher ratios (3× phones) would triple canvas memory for no visible gain on 800/1600 px frames. */
export const MAX_DPR = 2

export type Rect = { x: number; y: number; width: number; height: number }

/** Backing-store size of a canvas shown at `cssWidth` × `cssHeight` CSS pixels. */
export function canvasPixelSize(cssWidth: number, cssHeight: number, dpr: number): { width: number; height: number } {
  const ratio = Math.min(dpr, MAX_DPR)
  return { width: Math.round(cssWidth * ratio), height: Math.round(cssHeight * ratio) }
}

/** Largest rect with the image's aspect ratio that fits in the box, centred. */
export function fitContain(imageW: number, imageH: number, boxW: number, boxH: number): Rect {
  const scale = Math.min(boxW / imageW, boxH / imageH)
  const width = imageW * scale
  const height = imageH * scale
  return { x: (boxW - width) / 2, y: (boxH - height) / 2, width, height }
}
