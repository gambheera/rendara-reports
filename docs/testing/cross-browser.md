# Cross-browser & print fidelity (E10-S5)

A reporting product is judged on its **rendered output**, so that output has to
look right in every browser a host app runs in — on screen *and* on paper. This
doc records how Rendara verifies that (a Playwright matrix over the renderer's
visual goldens, screen + print) and the **known cross-engine differences** the
story requires us to document.

## Browsers → engines → Playwright projects

There are four named target browsers but only **three rendering engines**. What a
browser paints is decided by its engine, so the matrix is keyed on engines:

| Target browser | Engine     | Playwright project        |
| -------------- | ---------- | ------------------------- |
| Google Chrome  | **Blink**  | `chromium`                |
| Microsoft Edge | **Blink**  | `chromium` (same engine)  |
| Mozilla Firefox| **Gecko**  | `firefox`                 |
| Apple Safari   | **WebKit** | `webkit`                  |

**Chrome and Edge both ship Blink** (Edge has been Chromium-based since 2020), so
they rasterize a given DOM identically on a given OS — a separate Edge baseline
would be a byte-for-byte duplicate of the Chromium one. One Blink baseline
therefore represents both, and we don't run a redundant branded-channel project.

Playwright's `webkit` / `chromium` are the **engines** Safari / Chrome build on,
not the branded consumer apps; they are the faithful, CI-reproducible proxies for
those engines. (Branded channels — `channel: 'chrome'` / `'msedge'` — need the
real browser installed on the runner and render pixel-identically to bundled
Blink for our fixtures, so they add cost without adding signal.)

## What the matrix covers

The matrix lives where render fidelity is proven — the **`visual` target** in
[`apps/visual-e2e`](../../apps/visual-e2e) — not in the functional e2e suites (see
[below](#why-functional-e2e-stays-chromium-only)). Every renderer golden is
snapshotted on **all three engines**, in **both** media:

- **Screen** — the normal on-screen render.
- **Print** — the same fixture under `page.emulateMedia({ media: 'print' })`,
  which applies the renderer's genuine `@media print` stylesheet
  (`RENDERER_PRINT_CSS`; white sheet, collapsed inter-page gaps,
  `@page { margin: 0 }`, `print-color-adjust: exact`; see
  [ADR 0010](../adr/0010-renderer-print-stylesheet.md)).

The goldens (certificate, one-of-each element, plain table, grouped table,
multi-page document, watermarked page — see
[visual-regression.md](visual-regression.md)) exercise text, shapes, images,
banded/bordered tables, `transform: scale()` zoom, and semi-transparent
watermark fills, so the matrix touches the engine behaviours that actually differ
in a document renderer.

```bash
pnpm visual                       # full matrix: chromium + firefox + webkit
pnpm nx run visual-e2e:visual:firefox   # one engine (chromium|firefox|webkit)
pnpm visual:update                # regenerate every engine's baselines
```

## Per-engine baselines are expected — and are not regressions

The **layout** is identical across engines by construction: positions, page
count, column widths and text content come from the shared engine/renderer (the
goldens are pre-rendered DOM), so nothing *structural* varies between Blink,
Gecko and WebKit. What varies is **pixel rasterization** — glyph anti-aliasing,
edge/curve smoothing, sub-pixel rounding. That is inherent to having three
independent engines and is why each engine gets **its own baseline**
(`<name>-<engine>-linux.png`), exactly as each OS gets its own (canonical
baselines stay Linux-only and CI-generated — see
[ADR 0001](../adr/0001-visual-regression-determinism.md)). A pixel delta between
`-chromium-linux.png` and `-webkit-linux.png` is normal; a delta between two runs
of the **same** engine is a regression.

## Known cross-engine differences

These are the differences that show up in our output. None change layout or
content; all are pixel-level and are handled either by an embedded font + the
config's tolerances (`maxDiffPixelRatio: 0.01`, `threshold: 0.2`) or by the
per-engine baseline set.

| Area | Difference | How it's handled |
| ---- | ---------- | ---------------- |
| **Text rasterization** | Blink, Gecko and WebKit hint and anti-alias glyphs differently, so edges differ by a sub-pixel even with the identical font. | Font is **embedded** (woff2 data URI) so only rasterization — not availability — varies; absorbed by per-engine baselines + tolerances. |
| **Shape edges & curves** | Anti-aliasing of rect/line borders and ellipse curves differs per engine. | Per-engine baselines + tolerances. |
| **`transform: scale()` (multi-page zoom)** | Sub-pixel rounding of scaled content differs slightly across engines. | Reduced-zoom multi-page golden has its own per-engine baseline; tolerances absorb the rounding. |
| **`print-color-adjust`** | Backgrounds/table-bands/watermark fills are dropped in print by default. Blink/WebKit honour `-webkit-print-color-adjust`; Firefox honours the **unprefixed** `print-color-adjust` (v97+). | `RENDERER_PRINT_CSS` emits **both** the prefixed and standard properties, so fills survive print in all three engines. |
| **`@page { margin: 0 }`** | The physical print margin box is owned by the browser/print dialog, not the page content. | The screenshot captures the **emulated print media** (the content stylesheet), which is consistent across engines; the physical margin box is out of the snapshot's scope and is a print-dialog concern, not a fidelity one. |
| **WebKit device scale** | `devices['Desktop Safari']` defaults to a HiDPI device scale, which would double the raster and diverge the baseline. | The config re-asserts `deviceScaleFactor: 1` (and viewport/colour-scheme) **after** the device preset in every project. |

## Seeding & updating the baselines

Canonical baselines are **Linux-only** and produced in CI (a Windows/macOS dev
machine can't generate `-linux.png`). The `Cross-browser` workflow
([`.github/workflows/cross-browser.yml`](../../.github/workflows/cross-browser.yml))
installs all three engines, **seeds** the baselines (`visual:update` — which
renders every screen+print golden on every engine and fails only if a render
breaks), **self-checks** them (`visual` — diffs against the just-seeded set to
prove per-engine diffing is stable), and uploads the generated `-linux` baselines
+ Playwright report as an artifact.

To adopt them, a maintainer downloads the `cross-browser-visual` artifact and
commits the `-linux.png` files (reviewing the images — "no unreviewed pixel
diffs", brief §9). Once committed, the **comprehensive regression gate over those
baselines** is the E10-S6 `Visual regression` workflow
([`visual.yml`](../../.github/workflows/visual.yml)) — this story establishes and
documents the matrix, E10-S6 turns it into the single pre-release visual gate (see
[visual-regression.md](visual-regression.md#the-comprehensive-gate-e10-s6)). When
an output change is intentional, re-run `visual:update` in the canonical (CI)
environment and commit the new baselines with an explanation — never
blind-overwrite.

## Why functional e2e stays chromium-only

Cross-browser risk in this product is a **rendering** concern, so the matrix is on
the renderer's visual goldens. The functional e2e suites
([`designer-e2e`](../../apps/designer-e2e), [`viewer-demo-e2e`](../../apps/viewer-demo-e2e))
verify **interaction and wiring**, not pixels, and deliberately stay on a single
fast, deterministic engine (`chromium`) — running full designer/viewer flows on
three engines would multiply flake and CI time for signal the visual matrix
already provides. Keeping them chromium-only is an intentional split, not a gap.
