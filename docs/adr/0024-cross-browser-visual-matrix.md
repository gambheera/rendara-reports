# ADR 0024 — Cross-browser fidelity via a three-engine visual matrix

- **Status:** Accepted
- **Date:** 2026-07-03
- **Story:** E10-S5 · Cross-browser & print fidelity

## Context

The viewer renders reports inside other people's Angular apps, which run in every
major browser. The story requires output "verified on Chrome, Edge, Firefox,
Safari (screen + print); known differences documented" with a "Playwright matrix
across browsers; print snapshots compared" (brief §9 UI-fidelity).

The relevant facts already in the repo:

- Render fidelity is proven by the **`visual` Nx target** in `apps/visual-e2e`:
  six goldens, each snapshotted **on screen and under the print stylesheet**
  ([ADR 0010](0010-renderer-print-stylesheet.md)), consolidated in E4-S8. The
  config was **chromium-only**.
- Baselines are **OS-rasterizer-specific**, so they are Linux-canonical and
  CI-generated ([ADR 0001](0001-visual-regression-determinism.md)); the snapshot
  path already carries a `{projectName}` segment. **No baselines are committed
  yet** — the target is "armed but unseeded".
- The functional e2e suites (`designer-e2e`, `viewer-demo-e2e`) are chromium-only
  and carry a comment deferring the cross-browser matrix to "brief Epic 10" —
  i.e. this story.

The four named browsers reduce to **three rendering engines**: Chrome and Edge
both ship **Blink**; Firefox is **Gecko**; Safari is **WebKit**. What a browser
paints is decided by its engine.

## Decision

1. **Verify fidelity per engine, on the visual target.** Add `firefox` (Gecko)
   and `webkit` (WebKit) projects beside `chromium` (Blink) in
   `apps/visual-e2e/playwright.visual.config.mts`, so every golden's **screen and
   print** snapshot runs on all three engines. One Blink baseline represents
   **both Chrome and Edge** (identical engine → identical raster on a given OS); a
   branded `channel: 'chrome'`/`'msedge'` project would only duplicate it, so we
   don't run one. Playwright's `webkit`/`chromium` are the engines Safari/Chrome
   build on — the faithful, CI-reproducible proxies.

2. **Re-assert the determinism knobs per project.** `viewport`,
   `deviceScaleFactor: 1` and `colorScheme: 'light'` are spread in **after** each
   `devices[...]` preset (notably Desktop Safari's HiDPI scale), so the only
   variable between engine baselines is the engine's own rasterizer.

3. **Store one baseline per engine.** `<name>-<engine>-linux.png`, via the
   existing path template. Cross-engine pixel deltas are expected (independent
   rasterizers); only a same-engine delta is a regression. Layout/content is
   identical across engines by construction (shared engine + pre-rendered DOM).

4. **Seed with a thin CI job, gate later.** `.github/workflows/cross-browser.yml`
   installs the three engines, **seeds** the Linux baselines (`visual:update`),
   **self-checks** them (`visual`), and uploads them + the report as an artifact
   for a maintainer to review-and-commit. The **comprehensive regression gate
   over committed baselines is E10-S6**; this story establishes, exercises and
   documents the matrix.

5. **Keep functional e2e chromium-only.** Cross-browser risk here is a rendering
   concern; the matrix belongs on the visual goldens. Interaction/wiring e2e stays
   on one fast engine — documented, not accidental.

Known cross-engine differences (text rasterization, shape/curve anti-aliasing,
`transform: scale()` rounding, `print-color-adjust` prefixing, `@page` margins,
WebKit device scale) and their mitigations are documented in
[`docs/testing/cross-browser.md`](../testing/cross-browser.md).

## Consequences

- **+** Report output is proven to render on all three engines for both screen and
  print, satisfying the story with a faithful engine-level matrix.
- **+** The known-differences doc + per-engine baselines make cross-engine pixel
  deltas explicable, so they don't read as regressions.
- **+** Reuses the existing goldens, print stylesheet and path template — no new
  fixtures, no renderer change, no schema/public-API impact.
- **−** The baseline set triples (× 3 engines); more images to seed and review.
  Bounded by the same six goldens and produced by the CI seed job.
- **−** Firefox/WebKit binaries add install/run time to the new workflow.
  Contained to its own thin slice, off the fast functional gate.
- **−** The seed job self-checks rather than gating committed baselines, so it does
  not yet catch a regression against a committed set — deliberately deferred to
  E10-S6.

## Alternatives considered

- **Branded Chrome + Edge channels as separate projects.** Rejected: same Blink
  engine → duplicate baselines; needs the real browsers on the runner for no added
  signal.
- **Run the full functional designer/viewer e2e across three engines.** Rejected:
  multiplies flake and CI time for interaction tests, where the cross-browser risk
  is rendering — already covered by the visual matrix.
- **A single tolerance-only baseline shared across engines.** Rejected: cross-
  engine rasterization differences are far larger than pixel thresholds can absorb
  without also hiding real regressions (the same reason ADR 0001 rejected cross-OS
  tolerance).
- **Hard-gate the new workflow against committed baselines now.** Rejected: no
  Linux baselines exist yet and a Windows dev machine can't produce them; a
  permanently-red gate until a manual seed contradicts the E0-S5/E4-S8 seeding
  model. Seed now, gate in E10-S6.
