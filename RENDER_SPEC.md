# Render spec: 360° image sequences

What the viewer needs from a 3D artist for one product turntable. Every rule here exists because breaking it
shows up in the viewer: a wobbling product, a jump between two frames, a blurry zoom, or a delivery that has to
be mapped by hand.

The demo's own frames (Wrenmoor Sofa, Stone and Fjord) follow this spec; see
[How the demo frames were made](#how-the-demo-frames-were-made).

## At a glance

| | Requirement |
|---|---|
| Frames | **72 per colour variant**, one row, 5° apart |
| Motion | The product turns on a turntable; camera, lights and environment never move |
| Direction | Frame `i` shows the product turned **−i × 5°, clockwise seen from above** |
| First frame | Three-quarter view: the camera sits 35° to the right of the product's front |
| Rotation centre | Centre of the product's footprint (bounding box x/z), base on the floor |
| Framing | Identical camera for all 72 frames, fitted once to the widest angle |
| Masters | PNG, sRGB, 16:10, at least **3200 × 2000**, opaque background |
| Names | `<product-id>/<variant-id>/frame-NN.png`, `NN` = `00` … `71` |
| Manifest | One `manifest.json` per product (below) |

## Frames and direction

- **72 frames, a single camera row.** 5° per frame is smooth under a finger or a mouse; 36 frames visibly stutter
  when dragged slowly, and 120 frames cost 67% more memory and download for little gain. No vertical rows: the
  viewer turns around one axis only.
- **Turntable, not orbit.** Rotate the product, keep the camera, the lights and the HDRI fixed. Reflections and
  shadows then move across the product the way they would in a showroom, and they stay consistent from frame
  to frame.
- **Direction and start.** Frame `00` is the hero three-quarter view (camera 35° to the right of the product's
  front, 15° above the horizon in the demo). Frame `i` is the product rotated by −i × 5° around the vertical
  axis, which is clockwise seen from above. The viewer maps a drag to the right to earlier frames so the front
  follows the hand; a sequence in the opposite direction would spin against the user's finger.
- **Every colour variant is its own full sequence** with the same camera, framing and frame numbering. A colour
  is never recoloured in post: fabric, shadows and light bounce change with the colour.

## Rotation centre

The product must turn around the centre of its own footprint: the centre of the bounding box in x and z, with
the base standing on the floor at y = 0. An off-centre pivot makes the product swing sideways while it turns,
which is the most common defect in delivered turntables.

How it is checked (`npm run render:check` in this repo, using a level orthographic camera):

- In the four frames where a side of the bounding box faces the camera (frames 11, 29, 47 and 65 for a 35°
  start), the silhouette is centred within 1 px at 800 px wide. A pivot 5 cm off moves it by about 19 px.
- The base line never moves by more than 2 px (no bobbing).
- The total sideways drift stays under 4% of the frame width.

The drift can never be zero for a product whose footprint is not symmetric front to back: even with a perfect
pivot, the Wrenmoor Sofa leans ±1.8% at the diagonal views. That is why the check looks at the four
axis-aligned frames for the centre and only bounds the drift elsewhere.

## Framing

- **One camera for the whole sequence.** Fit it once so the product's widest angle fills about 88% of the frame,
  centred vertically, then lock it. Never re-frame per angle: the product would change size between frames.
- **Same exposure, white balance and post-processing on every frame.** Batch the colour grade; a per-frame
  retouch shows up as flicker when the sequence is spun.
- **Opaque background**, the same seamless studio colour on every frame, with a soft contact shadow. The viewer
  draws frames edge to edge and does not composite transparency.

## Resolution and format

| | Size | Format | Made by |
|---|---|---|---|
| Master (delivery) | ≥ 3200 × 2000, 16:10 | PNG, sRGB, 8 or 16 bit | Artist |
| Viewer, rotation | 800 × 500 | WebP | Platform, from the master |
| Viewer, zoom and retina | 1600 × 1000 | WebP | Platform, from the master |

- **16:10** suits a long, low product (the sofa is 1.57 m wide and 0.8 m tall). Pick one ratio per product line
  and keep it; the viewer letterboxes anything else.
- The viewer rotates with the 800 px frames on every device and loads the 1600 px frame of the current angle
  only when the user stops or zooms in, so the masters must hold detail at least at twice 1600 px for print and
  for future zoom levels.
- Deliver PNG masters only. The platform makes every web size and format (WebP today, AVIF later) from them,
  so a new size never needs a re-render.

## File names

```
wrenmoor-sofa/
  manifest.json
  stone/
    frame-00.png
    frame-01.png
    …
    frame-71.png
  fjord/
    frame-00.png
    …
```

- Lower-case kebab-case ids for the product and the variants. The id is what the platform and the API use;
  the display name ("Fjord") lives in the manifest.
- Two-digit, zero-based frame numbers, no gaps. A missing or extra frame fails the upload instead of being
  mapped by hand.

## Manifest

One `manifest.json` per product, next to the variant folders:

```json
{
  "productId": "wrenmoor-sofa",
  "name": "Wrenmoor Sofa",
  "frameCount": 72,
  "stepDegrees": 5,
  "direction": "clockwise-from-above",
  "firstFrame": { "cameraAzimuthDegrees": 35, "cameraElevationDegrees": 15 },
  "aspectRatio": "16:10",
  "masterSize": { "width": 3200, "height": 2000 },
  "variants": [
    { "id": "stone", "name": "Stone" },
    { "id": "fjord", "name": "Fjord" }
  ]
}
```

The upload checks the manifest against the files (frame count, names, sizes, ratio) before anything is
processed. The platform then stores its own record of the derived files; in this demo that record is
[`src/mocks/data/frames-manifest.json`](src/mocks/data/frames-manifest.json), the byte size of every WebP
frame, which the mock API uses for export estimates and `Content-Length`. The frontend never builds a frame URL
from these names: every URL comes from the product API.

## How the demo frames were made

The demo has no artist, so `tools/render` produces a sequence that follows this spec:

- **Model:** [`Sofa_01`](https://polyhaven.com/a/Sofa_01) by Kirill Sannikov, Poly Haven, CC0. The Fjord fabric
  is a recoloured copy of the diffuse texture: a mask built with `sharp` from luminance and saturation keeps the
  dark wood unchanged.
- **Light:** the [`photo_studio_01`](https://polyhaven.com/a/photo_studio_01) HDRI (Poly Haven, CC0) and a
  seamless light floor.
- **Render:** path tracing with `three-gpu-pathtracer` in headless Chromium driven by Playwright, 256 samples per
  frame, 5 bounces, ACES tone mapping, rendered at 1600 × 1000 (about 71 s per frame on a GTX 1650, about 3 h for
  144 frames). The demo has no masters: `sharp` writes the 1600 px WebP (quality 82) and a Lanczos-resized 800 px
  WebP (quality 80) straight from the render. 288 files, 12.5 MB.

```bash
npm run render:assets   # download the model and HDRI (md5-checked), build the variant textures
npm run render:check    # rotation-centre check on silhouettes
npm run render:frames   # path-trace all frames (resumes; --samples, --mode raster for a quick pass)
```

**GPU flags are Windows-only.** `tools/render/render-browser.ts` starts Chromium with
`--force_high_performance_gpu --ignore-gpu-blocklist --enable-gpu --use-angle=d3d11`. They were set for a Windows
laptop with an integrated GPU and an NVIDIA card: they force the discrete GPU and the Direct3D 11 backend.
`--use-angle=d3d11` does not exist on macOS or Linux; there, remove it from `GPU_ARGS` (Chromium picks Metal or
OpenGL/Vulkan by itself) and check the `GPU:` line the script prints before a long render.
