# Lumenfold Portal: 360° viewer and export demo

[![CI](https://github.com/btrongtin/asset-portal-360/actions/workflows/ci.yml/badge.svg)](https://github.com/btrongtin/asset-portal-360/actions/workflows/ci.yml)

**Live demo: <https://asset-portal-360.vercel.app/>**

A product page from a fictional CGI studio's client portal. It does two things:

1. **A 360° viewer built from an image sequence**: 72 path-traced frames drawn on a canvas, loaded in priority
   order, with drag, inertia, zoom (buttons, wheel, pinch), a sharper frame when you stop, and colour variants.
   It works with a mouse, a keyboard and touch.
2. **A long-running export and download flow**: a background packaging job with real progress, then a download
   with byte-level progress, cancel, retry, and resume from the same byte after a lost connection.

There is no backend. The API is mocked inside the page (MSW), the frames are static files on Vercel's CDN, and a
**Demo controls** panel lets you break the network and the server on purpose.

![Rotating the sofa, zooming in, switching to the Fjord colour, exporting, losing the connection at 37% and resuming](docs/demo.gif)

> All names are made up: Lumenfold Studio (the studio), Aldervane (its client), Wrenmoor Sofa (the product), Stone
> and Fjord (the colours). The 3D model and lighting are CC0 assets from Poly Haven (see [Credits](#credits)).

## Contents

- [What to try](#what-to-try)
- [Run it locally](#run-it-locally)
- [Browser support](#browser-support)
- [How it is built](#how-it-is-built)
- [Decisions and trade-offs](#decisions-and-trade-offs)
- [Limitations](#limitations)
- [Testing](#testing)
- [How I used AI](#how-i-used-ai)
- [Next steps](#next-steps)
- [Credits](#credits)

## What to try

1. **Open it on a phone.** Drag to turn the sofa, pinch to zoom in on the fabric, pan while zoomed. At 1× a
   vertical swipe still scrolls the page.
2. **Throttle the network** (DevTools → Network → Slow 4G) and reload. The first frame shows quickly and you can
   turn the sofa before all 72 frames have arrived: it starts coarse and fills in.
3. **Switch Stone ↔ Fjord**, also while zoomed and mid-load. The old colour's requests are aborted; frames never mix.
4. **Export images** → pick colours and a format. The estimate comes from the API. The tray in the corner (a bar at
   the bottom on phones) shows `Preparing 48/144 images` while you keep using the viewer, then `Download (11.6 MB)`.
5. **Open Demo controls** (bottom left on desktop, in the header on phones) and make things go wrong:
   - `Drop network now` during a download → `Connection lost at 37%…`; `Restore network` → it resumes from that
     byte. The request log shows `Range: bytes=N-`, `If-Range` and a `206`.
   - `Fail next packaging` → `Couldn't package the images (server error).` with **Retry**.
   - `Server ignores Range` or `File changes mid-download`, then drop the network → `Can't resume, restarting from
     the beginning: …` with the reason.
   - `File requests fail (server error)` → automatic retries, then `Download paused at N%.` with **Resume download**.
   - `Fail some frames` + reload → a few frames fail on the first try and are retried (the log shows `500`, then
     `200`); a frame that keeps failing is skipped and the nearest one is drawn instead.
   - Reload in the middle of a download → the job is still in the tray; the download restarts from zero and says why.
   - **Cancel** stops the job on the server (`DELETE`) or aborts the transfer, depending on the stage.

## Run it locally

Node 24 (what CI uses).

```bash
npm ci
npm run dev            # http://localhost:5173
npm run build && npm run preview

npm run lint
npm run typecheck
npm test               # unit tests (Vitest)
npm run test:coverage  # unit tests with the coverage gate CI uses
npx playwright install chromium webkit
npm run e2e            # builds, serves on :4173, runs both Playwright projects
E2E_PORT=4174 npm run e2e   # when something else already holds :4173
```

The frames in `public/assets` are committed. Re-rendering them needs a GPU and takes about three hours; see
[RENDER_SPEC.md](RENDER_SPEC.md#how-the-demo-frames-were-made). The render scripts in `tools/render` run with
Node's TypeScript type stripping and have their own `tsconfig.tools.json` without `paths`: any file under `src`
that they import (`src/domain/frame-size.ts`, `src/shared/lib/math.ts`, …) must not use the `@/` alias and must
import with a `.ts` extension.

## Browser support

| Platform | Supported |
|---|---|
| iOS / iPadOS (Safari, and every iOS browser, all WebKit) | **18 and later**, about 98% of iOS devices at the end of October 2026 |
| macOS Safari | 18 and later |
| Chrome, Edge, Firefox (desktop and Android) | The two latest versions |

Every API the app needs exists since Safari 16.4, so the iOS 18 floor needs no polyfill or fallback branch:

| API | Safari / iOS | Chrome | Firefox | Used for |
|---|---|---|---|---|
| Pointer Events, `setPointerCapture` | 13 | 55 | 59 | Drag to rotate |
| `touch-action: pan-y` | 13 | 36 | 52 | Page scroll at 1×, custom pinch |
| `ResizeObserver` | 13.4 | 64 | 69 | Canvas size |
| `createImageBitmap`, `ImageBitmap.close()` | 15 | 50 | 42 | Decoding frames ahead of drawing |
| `Response.body` (`ReadableStream`) | 10.3 | 43 | 65 | Byte progress |
| Transferable `ReadableStream` | 27 | 87 | 103 | **Not used**, see the mock decision below |

Source: MDN browser-compat-data 8.1.11; iOS version share from TelemetryDeck.

## How it is built

Vite 8, React 19, TypeScript 6.0 (strict), Tailwind 4 and shadcn/ui (Radix), TanStack Query, MSW 3.0.8 (pinned),
fflate, Vitest, Playwright. Frames rendered with three.js and `three-gpu-pathtracer`, encoded with `sharp`.

```
src/
  domain/                  API types shared by the app and the mock
  shared/                  pure utils (math, format, async, LRU, store), apiFetch, ConnectivityMonitor
  features/viewer/core/    frame math, preload order, frame store, zoom, gestures, inertia, controller
  features/viewer/ui/      React components that attach the controller to a canvas
  features/export/core/    Range rules, download reducer, downloader, download manager, tray copy
  features/export/api/     TanStack Query hooks (estimate, job polling)
  features/export/ui/      dialog, tray, hooks
  features/demo-controls/  the Demo controls panel and request log
  mocks/network.ts         the only file that touches MSW's experimental API
  mocks/server/            the mock "server": jobs, zip builder, fake print file, byte stream
  mocks/handlers/          thin MSW handlers over mocks/server
tools/render/              the local render pipeline (not in the bundle)
e2e/                       Playwright specs
```

Logic lives in plain TypeScript modules under `core/` with unit tests next to them; React components only connect
that logic to the DOM. The mock server is plain TypeScript too: it gets storage, clock, assets and the Demo
controls through a context object, and the MSW handlers are a thin layer on top.

## Decisions and trade-offs

### The mock runs inside the page, not in a Service Worker

MSW is set up with `defineNetwork` and a `FetchInterceptor` in the page (`src/mocks/network.ts`), the same in dev,
e2e and production. I tried MSW's usual Service Worker mode first, in a spike on Chromium and WebKit, and dropped it:

- To stream a mocked body from the page to the worker, MSW needs a transferable `ReadableStream`, which Safari only
  has since 27 (about 36% of iOS devices). Without it MSW reads the **whole** body first: progress would jump from
  0 to 100% on most iPhones, and a connection drop mid-file could not be simulated.
- In worker mode every request in scope goes through the worker, including the frame images. DevTools throttling
  then did not slow them down in the spike (2 MB at 200 KB/s finished in 25 ms), so a reviewer on "Slow 4G" would
  not see the priority preload.

The costs: `defineNetwork` is experimental, so `msw` is pinned to 3.0.8 and all of its setup lives in one file;
mocked requests do not appear in the DevTools Network tab, so the Demo controls have a request log; and only `fetch`
is intercepted, so the viewer loads frames with `fetch` + `createImageBitmap`, never `<img>`.

### What is real and what is mocked

| Part | In this demo | In production |
|---|---|---|
| Frontend: create job, poll, byte progress, cancel, retry, resume, errors | **Real.** Point it at a real API and it works | Same code |
| Packaging on the server | Simulated from the job's `createdAt` and the speed set in Demo controls; the UI never advances progress on a timer | A job queue converting each original (libvips) and zipping |
| Web presets (WebP 1600 / 800) | **A real zip** of the frames on the CDN, built with fflate (store mode, fixed `mtime`), one folder per colour | Zip on object storage |
| Print preset (PNG originals) | **Demo data**: 80.6 MB of seeded bytes, identical on every build, labelled "demo data" in the dialog | About 2 GB of PNG originals |
| Resume | Client logic is real; the mock slices the exact bytes and answers `206` | Storage/CDN support `Range` natively |
| Losing the network | Simulated from Demo controls | The real network |

The zip and the fake print file are rebuilt byte-for-byte identical on every request, so the `ETag` survives a
reload and a resumed download is stitched from two halves of the same file.

### The frontend never builds an asset URL

Every frame URL comes from `GET /api/products/:id`. Moving the frames from `public/` to object storage with signed
URLs changes the API response, not the viewer. The same rule handles caching: Vercel serves `/assets/*` with a
one-year `immutable` header (`vercel.json`), which suits the hashed JS and CSS; the frame file names are not hashed,
so in production the API would hand out versioned frame URLs.

### Viewer: canvas, priority preload, 800 px plus a sharp frame on idle

- Frames are decoded with `createImageBitmap` and drawn on a canvas sized to the element with `ResizeObserver`;
  device pixel ratio is capped at 2. Changing `img.src` flashes, and drawing in `requestAnimationFrame` from a
  ref keeps React out of the drag loop: the slider's `aria-valuenow` updates only when the angle changes.
- Preload order: frame 0, then every 8th, every 4th, every 2nd, then the rest, at most 6 requests at a time. You can
  turn the sofa almost at once; until a frame arrives the nearest loaded one is drawn.
- Rotation uses 800 px frames on every device (72 × 800 × 500 × 4 B ≈ 115 MB decoded). After about 200 ms
  without movement, and only if the canvas needs more than 800 real pixels, the 1600 px frame of the **current
  angle** is fetched and drawn over it. Loading all 72 at 1600 px would be about 460 MB. Up to 6 sharp frames are
  kept in an LRU cache; evicted bitmaps are `close()`d.
- Switching colour aborts the old requests and closes the old bitmaps **before** loading the new set, so two sets
  are never held at once and a late frame of the old colour is never drawn.

### Pinch-zoom is built in, not the browser's

`touch-action: pan-y` keeps vertical page scrolling on the viewer at 1×, but it also turns off the browser's pinch
there. So two-finger pinch, wheel and the +/− buttons share one zoom model (pure TS, unit-tested): zoom around the
pinch centre, clamp the pan to the image, load the sharp frame. While zoomed, `touch-action` switches to `none`
(dragging pans instead of scrolling) and back to `pan-y` at 1×. Letting the browser zoom the whole page instead
would blur the image and break the layout.

### Download: stream into a Blob, resume only when it is safe

- Progress comes from `Content-Length` and the bytes read from `response.body`; without a length the tray shows
  bytes and speed only. Chunks are folded into a `Blob` every 8 MB rather than kept as hundreds of small arrays.
- Resume sends `Range: bytes=N-` with `If-Range: <ETag>`, and appends **only** to a `206` whose `Content-Range`
  starts exactly at byte N. A `200` (the server ignored `Range`, or the file changed) restarts from zero and says
  which of the two happened. Appending to a `200` would produce a corrupt zip.
- Any error while reading the body counts as a lost connection, because in-page mock errors and real network
  errors do not share an error type. Offline: wait for the network. Online: retry 3 times (1 s, 2 s, 4 s), then
  show **Resume download**.
- Server state (status, processed/total, size) lives in TanStack Query, polled every second and stopped at a final
  state or after 5 minutes. Client download state lives in a pure reducer. Nothing from the server is copied into
  the reducer, so the two never disagree.
- No duplicate jobs on a double click: the button disables at once and the `POST` carries an `Idempotency-Key`.

### Demo controls

Turning off Wi-Fi cannot cut a download whose "server" lives in the same page: in the spike the mocked stream ran
to the end and only the static frames failed. So the network is simulated: `Drop network now` errors the mock
stream at the current byte and flips the `ConnectivityMonitor` (the interface the download manager listens to)
to offline. The panel also sets download speed (0.5 / 2 / 10 MB/s), packaging speed, one-off server failures,
and keeps a request log with method, URL, status, `Range`, `If-Range` and bytes. It is collapsed by default, drawn
with a dashed outline and titled "simulates server and network behaviour" so it is never mistaken for the product.
Settings persist in `localStorage`; **Reset demo** clears the mock database. The e2e tests drive failures through
this same panel, with no test-only hooks.

### Export sizes

The web zips are real: 11.6 MB for both colours at 1600 px, 1.5 MB at 800 px, computed exactly from a manifest of
frame sizes that the render pipeline writes, so the dialog's estimate and the `Content-Length` match the file. The
print preset is 80.6 MB of demo data instead of the real ~2 GB: large enough for a ~40 s download at the default
2 MB/s to try resume on, small enough to hold in an iPhone's memory.

### Frames: path-traced, one row, 72 frames

72 frames 5° apart in one row, rendered locally with path tracing (256 samples, about 71 s per frame on a GTX 1650)
from a CC0 model. The second colour is a separate render with a recoloured fabric texture, as a studio would
deliver it: recolouring a photo-real frame in the browser would get shadows and bounce light wrong. The rotation
centre is checked automatically (`npm run render:check`). [RENDER_SPEC.md](RENDER_SPEC.md) is the brief a 3D
artist would get for real products.

### Hosting: Vercel Hobby

About 14 MB of frames is far below Vercel's 100 MB upload limit, and 100 deploys a day is plenty for one PR per
milestone. Netlify's free plan allows about 20 production deploys a month.

## Limitations

- **The whole download is held in memory.** `fetch` + `Blob` is fine for an 80 MB demo file. For multi-GB
  files, production should hand the browser a direct link (`Content-Disposition`) so it downloads, and resumes,
  on its own; the app would only show progress while the server prepares the file. The File System Access API
  is an option where supported.
- **Resume works within the same page session.** After a reload the job is still there (the export id and the mock
  database are in `localStorage`), but the download restarts from zero and the tray says so. Resuming after a
  reload needs the received chunks in IndexedDB or OPFS.
- **The mock lives in the page.** Its requests are not in the DevTools Network tab (use the request log in Demo
  controls), and turning off the real network breaks frame loading but does not cut the simulated download.
- **Not tested on a real iPhone or a Mac.** iOS is covered by Playwright WebKit emulating an iPhone 15 only. Decoded
  frame memory on iOS (about 115 MB per colour) was never measured on a device; reported canvas memory limits on
  iOS range from 224 to 384 MB. Memory on Android was not measured either.
- **Safari on macOS: trackpad pinch probably zooms the page.** Safari reports trackpad pinch as `gesturechange`
  events, not as `ctrl` + wheel, and the viewer does not handle them yet. Not checked on a Mac.
- **The print preset is demo data**, not PNG files.
- **One export at a time**, in one tab. Two tabs downloading the same export are not coordinated.
- **MSW's experimental API.** `defineNetwork` can change in a minor version; `msw` is pinned and contained in one
  file.
- **One JavaScript chunk** of 845 kB (299 kB gzipped), MSW included. Lighthouse scores are still high (below), but
  it is the first thing to split.

## Testing

| | Command | Result (final M7 commit) |
|---|---|---|
| Unit | `npm run test:coverage` | 465 tests; CI fails below 90% lines per area |
| E2E | `npm run e2e` | 46 tests × 2 projects: `desktop-chrome` (DPR 2) and `iphone-webkit` (iPhone 15) |
| Stability | `npx playwright test --repeat-each=3` | 252 passed, 0 failed, 0 flaky (24 skipped are project-specific, e.g. mouse wheel on desktop only) |
| Production | the same e2e suite against <https://asset-portal-360.vercel.app> | 84 passed, 8 project-specific skips |
| CI | GitHub Actions on every PR | lint, typecheck, unit + coverage, e2e on both projects |

**Coverage** (lines): `features/export/core` 100%, `features/viewer/core` 99.4%, `features/demo-controls/core`
100%, `shared` 98.8%, `mocks/server` 96.6%; 99% overall.

The unit tests cover behaviour, not implementation: preload order, frame math, zoom and pinch maths, inertia, the
Range rules, the download reducer, the manager's retry/resume/restart paths, byte-identical zips, job progress
from the clock, the exact UI copy for every tray state. Every "must have" in the scope and every "common mistake"
on its list (a `setState` per `pointermove`, frames mixing after a colour switch, listeners left after unmount,
progress past 100% or backwards, resuming without checking `206`/`Content-Range`/`ETag`, a zip that changes
between builds, polling that never stops, a blocking modal, …) is mapped to at least one named test. Tests added
for existing behaviour were checked by breaking that behaviour and watching them fail.

**Lighthouse** (13.6, mobile preset with simulated throttling, production URL, median of 3 runs, 1 December 2026):
**Performance 98, Accessibility 100, Best Practices 100** (FCP 0.8 s, LCP 0.8 s, TBT 130 ms, CLS 0).

**Real devices** (production URL, the scenario in [What to try](#what-to-try)):

| Device | Browser | Result |
|---|---|---|
| HP Victus 16 laptop (Ryzen 5 5600H, GTX 1650), Windows 11 25H2 | Chrome 157 | Every step passed |
| Samsung Galaxy A56 | Chrome 158 | Every step passed, including pinch, scrolling at 1× and Slow 4G |
| iPhone | Safari | **Not tested yet** |
| Mac | Safari | **Not tested yet** |

**Not checked yet:** a real iPhone (behaviour and memory), Safari's trackpad pinch on a Mac, and memory on Android
(`adb shell dumpsys meminfo` before and after the 72 frames load). These come right after this release.

## How I used AI

I built this with [Claude Code](https://www.anthropic.com/claude-code) from the first planning note to this README.

**What the AI did.** It wrote nearly all of the code, the tests and the docs, ran the spikes, and drafted the scope,
the technical decisions and a task-by-task implementation plan. I did not edit code by hand: when something was
wrong, I said what and why, and the fix went through the same test-first loop.

**What I did.** I set the scope and made the calls the plan is built on, after reading the spike results: the
in-page mock instead of a Service Worker, pinch-zoom as a must-have, 800 px frames with a sharp frame on idle,
path-traced frames, a real zip for the web presets and demo data for print, Vercel. I reviewed every pull request.
I read the core logic line by line wherever the architecture depends on it or a mistake would spread far, for
example:

- `src/mocks/network.ts` and the mock server's boundary: the only place that touches the experimental MSW API, and
  the reason the app could talk to a real API unchanged;
- the resume rules in `features/export/core` (`range.ts`, `download-manager.ts`): appending to anything but a
  `206` from the right byte silently corrupts the user's file;
- the split between TanStack Query (server state) and the download reducer (client state);
- the viewer controller's colour switch and sharp-frame cache: abort, `close()` before loading, LRU eviction, where
  a leak means a crashed mobile tab;
- the byte-identical zip and the `localStorage` mock database, which the `ETag` and reload behaviour depend on.

I read the UI components, styles and test scaffolding less closely, relying on the tests, lint, the e2e runs and
the reviews. I also ran the real-device checks.

**Guardrails.** Every task was test-first. Every deviation from the plan was written down with what it would cost
if wrong; the calls about product behaviour were mine. At the end of each milestone, a separate AI reviewer with no
memory of writing the code read the whole branch; 21 of its findings were fixed, each with a test that failed first.

**Where the AI was wrong**, and the checks above caught it:

- The path tracer lost its WebGL context above ~16 samples and wrote blank frames. Root-caused (samples were queued
  faster than the GPU finished them) and paced with `requestAnimationFrame`.
- The plan's rotation-centre threshold was impossible for this model. The AI measured why (the footprint is not
  symmetric) and I approved a different check: centred within 1 px on the four axis-aligned frames.
- The render resume trusted any file already on disk, so a half-written frame could ship. Caught in review.
- Speed and time left vanished 2.1 s after a stall instead of the 3 s I had approved. Caught in review.
- An e2e test was flaky when eight workers built zips at once; it now checks the copy on a preset with no build step,
  without raising any timeout.

## Next steps

- Resume after a reload: keep received chunks in IndexedDB or OPFS.
- Direct download links (and the File System Access API) for multi-GB exports.
- Check a real iPhone and a Mac; measure memory on iOS and Android; handle Safari's `gesturechange` for trackpad
  pinch.
- Real PNG conversion in a Web Worker (`OffscreenCanvas.convertToBlob`) instead of demo data.
- AVIF frames with a WebP fallback, served from versioned URLs.
- Split the bundle so the viewer does not wait for the export code.
- A fullscreen button, several exports in the tray, and a "request a new colour" action that sends an order to
  the studio.

## Credits

- [`Sofa_01`](https://polyhaven.com/a/Sofa_01) by Kirill Sannikov, and the [`photo_studio_01`](https://polyhaven.com/a/photo_studio_01)
  HDRI, from [Poly Haven](https://polyhaven.com), both [CC0](https://polyhaven.com/license).
- [Geist and Geist Mono](https://vercel.com/font) fonts, SIL Open Font License.
