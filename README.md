# Lumenfold Portal: 360° product viewer and image export

[![CI](https://github.com/btrongtin/asset-portal-360/actions/workflows/ci.yml/badge.svg)](https://github.com/btrongtin/asset-portal-360/actions/workflows/ci.yml)

**Live demo: <https://asset-portal-360.vercel.app/>** (also works on your phone)

## TL;DR

A product page from a CGI studio's client portal. The client opens a photoreal product, inspects it from every
angle, then downloads the whole image set, on a laptop or a phone, on a good connection or a bad one.

**What it does**

- **Spin the product 360°** by dragging, swiping or with the arrow keys. It responds within about a second, before all
  72 images have arrived, and gets smoother as they load.
- **Zoom in on the fabric** with a pinch, the mouse wheel or the +/− buttons. The image sharpens as you zoom, and
  also when you stop turning on a high-resolution screen.
- **Switch colours** (Stone, Fjord) at any time, even while zoomed, without the two colours ever mixing.
- **Export the image set** for web (WebP, 1600 or 800 px) or print. You see the file count and size before you
  start, and you can keep browsing while the server packages it.
- **Download with real progress**: percent, size, speed and time left, measured from the bytes that actually
  arrive. No bar that just runs on a timer.

**When something goes wrong, it says what happened and recovers**

| Situation | What the client sees |
|---|---|
| The connection drops mid-download | `Connection lost at 63%. Will resume automatically when you're back online.` Then it resumes **from 63%**, not from zero |
| The server keeps failing | Three automatic retries, then `Download paused at 63%.` with a **Resume download** button |
| The download can't be resumed (the file changed, or the server can't resume) | It starts over and says why |
| Packaging fails on the server | `Couldn't package the images (server error).` with **Retry** |
| The tab is reloaded or closed and reopened | The export is still there; the download restarts and says why |
| The client changes their mind | **Cancel** really stops the job on the server, not just in the UI |
| An image fails to load | Retried, and the viewer shows the nearest angle meanwhile; the page never breaks |
| Export is clicked twice | Exactly one job is created |

**Try every one of these yourself.** There is no real server: the API runs inside the page, so pulling out the
network cable can't break a download. Open **Demo controls** (bottom left; in the header on a phone) to cut the
network, slow it down or make the server fail, and watch the request log.

**Checked:** 476 unit tests and 48 end-to-end tests run on desktop Chrome and on an emulated iPhone on every
change. Tested by hand on an Android phone and a Windows laptop. Lighthouse on mobile: **Performance 98,
Accessibility 100, Best Practices 100**.

![Rotating the sofa, zooming in, switching to the Fjord colour, exporting, losing the connection at 37% and resuming](docs/demo.gif)

> Every name is made up: Lumenfold Studio, its client Aldervane, the Wrenmoor Sofa and its colours. The 3D model
> and lighting are free CC0 assets from Poly Haven (see [Credits](#credits)).

---

The rest is for engineers: [Run it](#run-it-locally) · [Browser support](#browser-support) ·
[How it is built](#how-it-is-built) · [Decisions](#decisions-and-trade-offs) · [Limitations](#limitations) ·
[Testing](#testing) · [How I used AI](#how-i-used-ai) · [Next steps](#next-steps) · [Credits](#credits)

## Run it locally

Node 24.

```bash
npm ci
npm run dev                  # http://localhost:5173
npm run lint && npm run typecheck
npm run test:coverage        # unit tests + the coverage gate CI uses
npx playwright install chromium webkit
npm run e2e                  # builds, serves on :4173 (E2E_PORT=4174 if it is taken), runs both projects
```

The frames in `public/assets` are committed; re-rendering them needs a GPU and about three hours (see
[RENDER_SPEC.md](RENDER_SPEC.md#how-the-demo-frames-were-made)). The scripts in `tools/render` use their own
`tsconfig.tools.json` without `paths`, so files under `src` that they import must not use the `@/` alias.

## Browser support

| Platform | Supported |
|---|---|
| iOS / iPadOS (every iOS browser is WebKit) | 18 and later, about 98% of iOS devices (October 2026) |
| macOS Safari | 18 and later |
| Chrome, Edge, Firefox (desktop and Android) | The two latest versions |

Everything the app needs exists since Safari 16.4 (Pointer Events, `touch-action`, `ResizeObserver`,
`createImageBitmap`, streamed `Response.body`), so there is no polyfill or fallback path. The one newer feature,
transferable `ReadableStream` (Safari 27), is deliberately not used; see the mock decision below. Sources: MDN
browser-compat-data 8.1.11, TelemetryDeck.

## How it is built

Vite 8, React 19, TypeScript 6 (strict), Tailwind 4 + shadcn/ui, TanStack Query, MSW 3.0.8 (pinned), fflate,
Vitest, Playwright. Frames path-traced with three.js and `three-gpu-pathtracer`, encoded with `sharp`.

All logic lives in plain TypeScript modules with unit tests next to them (`src/features/*/core`, `src/shared`,
`src/mocks/server`); React components only connect it to the page. The mock "server" is plain TypeScript too, and
`src/mocks/network.ts` is the only file that touches MSW.

## Decisions and trade-offs

- **The mock runs inside the page, not in a Service Worker.** In a spike, MSW's worker mode buffered the whole
  file before answering on Safari < 27 (most iPhones), so progress jumped from 0 to 100%; and DevTools throttling
  did not slow the frame images. In-page mocking fixes both. Costs: the API is experimental (version pinned, one
  file), and mocked requests don't show in the DevTools Network tab (hence the request log).
- **What is real and what is mocked.** The frontend is real: point it at a real API and it works. Packaging is
  simulated from the job's start time, never by a timer in the UI. The web zips are **real zips** of the frames,
  rebuilt byte-for-byte identical each time so resume can trust the `ETag`. The print preset is **80.6 MB of
  labelled demo data** standing in for about 2 GB of PNG originals: long enough to try resume (~40 s at the default
  2 MB/s), small enough for a phone's memory. The web estimates (11.6 MB and 1.5 MB) are exact, from a manifest of
  frame sizes.
- **The frontend never builds an image URL.** Every frame URL comes from the product API, so moving the frames to
  object storage with signed URLs changes the API, not the viewer. Vercel caches the hashed JS, CSS and fonts
  for a year (`vercel.json`); frame names are not hashed, so frames keep the default revalidation (production would
  serve versioned frame URLs and cache those for good).
- **Viewer memory.** It rotates with 800 px frames everywhere (about 115 MB decoded); after ~200 ms without
  movement it fetches the 1600 px frame of the current angle only, if the screen needs it. Loading every frame at
  1600 px would take about 460 MB. Frames load in priority order (first, every 8th, every 4th…) with at most 6
  requests at a time. Switching colour aborts the old requests and frees the old images first.
- **Custom pinch-zoom.** Keeping the page scrollable over the viewer (`touch-action: pan-y`) disables the browser's
  pinch there, so pinch, wheel and buttons share one tested zoom model. While zoomed, a drag pans instead of
  scrolling.
- **Resume only when it is safe.** Resume asks for `Range: bytes=N-` with `If-Range: <ETag>` and appends only to a
  `206` that starts at byte N; anything else starts over with a reason, because appending to a full answer
  corrupts the zip. Any read error counts as a lost connection.
- **Server state vs client state.** Job status comes from TanStack Query (polled every second, stopped at the end
  or after 5 minutes); the download is a pure reducer. Nothing is copied between the two.
- **Demo controls are required, not a gimmick.** A server living in the page keeps streaming when Wi-Fi goes off,
  so network loss is simulated: the mock stream breaks at the current byte and the app is told it is offline. The
  e2e tests drive failures through the same panel.
- **Path-traced frames.** 72 frames, 5° apart, one row, rendered locally; each colour is its own render, as a studio
  would deliver it. [RENDER_SPEC.md](RENDER_SPEC.md) is the brief a 3D artist would get.
- **Vercel Hobby.** 14 MB of frames is far below its limits; Netlify's free plan allows about 20 production
  deploys a month.

## Limitations

- **The download is held in memory** (`fetch` + `Blob`). Fine for 80 MB; for multi-GB files production should use
  a direct download link (`Content-Disposition`), or the File System Access API.
- **Resume works only within the same session.** After a reload the job survives but the download restarts;
  resuming across reloads needs IndexedDB or OPFS.
- **Mock requests are invisible in DevTools**, and turning off the real network breaks image loading but not the
  simulated download. Use Demo controls.
- **No real iPhone or Mac yet.** iOS is covered by an emulated iPhone 15 (WebKit) only. Memory was not measured
  on iOS or Android; reported iOS canvas limits are 224–384 MB against about 115 MB of frames per colour.
- **Safari on macOS:** a trackpad pinch probably zooms the page, not the sofa (Safari sends `gesturechange`
  events, which are not handled yet).
- **One export at a time, in one tab.** The print preset is demo data, not PNGs.
- **One 845 kB JavaScript bundle** (299 kB gzipped). Scores are still high, but it is the first thing to split.

## Testing

| | Result |
|---|---|
| Unit (`npm run test:coverage`) | 476 tests for the app, plus 62 for the demo-video tooling in `video/`; lines covered: export logic 100%, viewer logic 99.4%, shared 98.8%, mock server 96.6%; CI fails below 90% |
| End-to-end (`npm run e2e`) | 48 tests on desktop Chrome (retina) and an emulated iPhone 15; 3 runs in a row with 0 flaky; also passes against the production URL |
| CI | lint, typecheck, unit + coverage, end-to-end, on every PR |
| Lighthouse 13.6, mobile, production, median of 3 | Performance 98, Accessibility 100, Best Practices 100 |

Every "must have" of the scope and every "common mistake" on its list (state updates on every pointer move,
colours mixing, leaks after unmount, progress past 100%, resuming without checking `206`/`ETag`, polling that
never stops…) maps to a named test. Tests written for existing behaviour were checked by breaking that behaviour.

**Real devices** (production URL; view, inspect, switch colours, export, download, and the failure cases from Demo
controls: lost connection, packaging error, no resume, reload, cancel):

| Device | Browser | Result |
|---|---|---|
| HP Victus 16 laptop, Windows 11 | Chrome 157 | Every step passed |
| Samsung Galaxy A56 | Chrome 158 | Every step passed, including pinch, page scroll at 1× and Slow 4G |
| iPhone, Mac | Safari | **Not tested yet** |

## How I used AI

I built this with [Claude Code](https://www.anthropic.com/claude-code). It wrote nearly all of the code, tests and
docs, ran the spikes and drafted the plan. I did not edit code by hand: when something was wrong I said what and
why, and the fix went through the same test-first loop.

I set the scope and made the key calls after reading the spike results (in-page mock, pinch as a must-have, 800 px
frames plus a sharp frame on idle, path tracing, real zips, Vercel). I reviewed every pull request, and read line by
line the parts the architecture rests on or where a mistake spreads far: the mock network boundary, the resume
rules, the split between server and client state, the viewer's colour switch and image cache, and the
byte-identical zip. I read UI components and test scaffolding less closely, relying on tests and reviews. I ran the
device checks.

Guardrails: code written test-first; every deviation from the plan written down with its cost, smaller behaviour
calls included; and at the end of most milestones a separate AI reviewer with no memory of the work read the whole
branch. Its findings were fixed with a test that failed first, or that was shown to fail by breaking the code. The
reviewer caught, for example, a render resume that trusted half-written files and a speed display that vanished
too early; the AI's own checks caught blank frames from the path tracer and an end-to-end test that was flaky
under load.

## Next steps

- Resume across reloads (IndexedDB/OPFS) and direct download links for multi-GB exports.
- A real iPhone and Mac check, memory measurements, and Safari's trackpad pinch.
- Real PNG conversion in a Web Worker; AVIF frames from versioned URLs; a split bundle.
- Fullscreen, several exports at once, and a "request a new colour" order to the studio.

## Credits

- [`Sofa_01`](https://polyhaven.com/a/Sofa_01) by Kirill Sannikov and the
  [`photo_studio_01`](https://polyhaven.com/a/photo_studio_01) HDRI, from [Poly Haven](https://polyhaven.com),
  both [CC0](https://polyhaven.com/license).
- [Geist](https://vercel.com/font) fonts, SIL Open Font License.
