# ADR 0022 — Performance: page virtualization, a render-time benchmark, a bundle budget, and a lazy PDF exporter

- **Status:** Accepted
- **Date:** 2026-07-02
- **Story:** E10-S3 · Performance & budgets

## Context

The viewer must keep large reports responsive and ship a small bundle (brief §7,
§9). Four forces, from the story's acceptance:

1. **Large tables must virtualize** in the viewer's scroll view **while keeping
   pagination correct.** A 10k-row report paginates (deterministically) to hundreds
   of pages; painting every page's full DOM at once is wasteful.
2. A **render-time benchmark** for a 10k-row fixture must run in CI **within budget**,
   with regressions failing the build.
3. The **viewer bundle size** must be **budgeted in CI**.
4. **Heavy bits** (e.g. the PDF exporter) should **lazy-load**.

Constraints that shape the choices: pagination is the engine's pure, deterministic
output and must not change (the goldens depend on it); the shared renderer is used
by **both** the viewer and the **designer canvas** (design mode), so any change must
not disturb selection/drag; and the publishable viewer ships as a **single FESM**
(ADR 0013) whose packaging the clean-room/linker story (ADR 0016/0019) depends on.

## Decision

### 1. Virtualize at the **page** level, opt-in, in `ReportDocument`

The continuous scroll view keeps **every page _slot_** in the DOM (a cheap, correctly
sized box carrying `data-page-number` + per-page aria) but mounts the expensive
per-page `ReportRenderer` only for pages inside — or within an overscan of — the
viewport. The window is the pure `visiblePageWindow(...)` in `document-view-model.ts`
(uniform slot geometry → constant stride → simple arithmetic), fed a
`VirtualViewport` the host measures.

- Gated by a `virtualizePages` input, **default `false`**, and only active in
  `'continuous'` layout — so the designer canvas, the print mirror and the thumbnail
  rail (all single-page or non-virtualized) are byte-stable.
- The **current page is always mounted** even when outside the window, so
  navigation/search targets exist before a scroll settles.
- Degrades to "render every page" whenever no viewport is measured, so a page is
  never wrongly hidden.
- The viewer owns the scroll container, so it measures the `VirtualViewport`
  (`viewer-virtualization.ts`) on scroll, on resize (a `ResizeObserver`), and after
  each render, holding it in a **value-equal** signal so a remeasure to the same
  position neither re-renders nor loops.

Because virtualization only decides _which already-paginated pages to mount_, the
paginator's page count and per-page content are untouched — pagination stays correct.

### 2. Render-time benchmark as a `PERF_BENCH`-gated Vitest spec

`libs/report-renderer/src/lib/render-benchmark.spec.ts` runs the viewer's pipeline
(**bind → resolve → paginate**, plus rendering one page) over a **10,000-row**
grouped table, warms up, then compares the **minimum** of several runs to a generous,
env-overridable budget (`PERF_BUDGET_MS`, default 12 s). It also asserts correctness
(every row placed once, grand total present). It lives in the renderer (the only lib
allowed to compose schema + engine + the headless serializer) and runs under
Vitest/Vite so JSONata resolves as in the engine's specs. It is gated behind
`PERF_BENCH=1` (set by `pnpm perf:bench` → `tools/perf-bench.mjs`) so it never slows
the normal unit suite; CI runs it in `.github/workflows/perf.yml`. The deterministic,
always-on 10k-row **pagination-correctness** check lives in the engine's
`performance.spec.ts` (pre-resolved rows, no timing).

### 3. Bundle-size budget on the gzipped FESM

`tools/verify-viewer-budget.mjs` measures the built, self-contained FESM's **gzipped**
size and fails over a budget (default **65 KB gzip**; override
`VIEWER_BUNDLE_BUDGET_GZIP_KB`). It is wired into the `report-viewer:pack` target, so
the existing `viewer-apf-build` CI job (release.yml) enforces it. Gzip is
deterministic, so the budget is tight enough to catch a real regression (a heavy dep,
a lost tree-shake) with modest headroom.

### 4. Lazy-load the default PDF exporter via a dynamic `import()`

The viewer's only static edge into the ~1k-line PDF path (`default-pdf-exporter` →
`renderDocumentToPdf`) becomes `await import('./default-pdf-exporter')` inside the
export handler, so it is out of the component's eager module graph and fetched only
on the first export (a host that injects its own `pdfExporter`, or never exports,
never loads it). A source-level guard test pins the boundary.

## Consequences

- **+** A 10k-row report mounts only a handful of pages in the scroll view; scroll
  height, page positions, the scroll spy, search and print are all unchanged because
  the slots persist.
- **+** Two CI budgets (render-time + bundle-size) now fail the build on a regression,
  and the benchmark doubles as a large-data correctness check.
- **+** The PDF path is deferred out of the eager load path; a splitting-capable
  consumer bundler can emit it as a separate chunk.
- **−** ng-packagr emits a **single FESM**, so the dynamic import is preserved but the
  PDF code is still **inlined** in that one file — the published bundle size is
  ~unchanged; the win is deferred evaluation + consumer-side splittability, not a
  smaller FESM. Reshaping the APF into multiple chunks was out of scope (see below).
- **−** The render-time budget is wall-clock and therefore generous (min-of-N +
  headroom); it catches order-of-magnitude regressions, not small deltas.
- **−** The viewer now reaches into rendered `.rdr-page-slot` geometry to measure the
  viewport — a small structural coupling, mitigated by keeping the window maths pure
  and the measurement in one tested helper.

## Alternatives considered

- **CDK `cdk-virtual-scroll-viewport`** — would replace the viewer's own scroll
  container and scroll-spy/`scrollToCurrent`/search-scroll machinery, and complicate
  the print mirror; a custom page window reuses the existing scroll model and keeps
  the maths pure and unit-tested. Uniform page geometry makes the custom window
  trivial anyway.
- **Row-level virtualization inside a page** — fights the absolutely-positioned,
  paginated model and would break print/PDF and pagination; the page is the correct
  virtualization unit.
- **Auto-detecting the scroll parent inside `ReportDocument`** (self-contained
  virtualization) — needs ancestor-walking + DOM measurement that is hard to unit-test
  and would risk the design-mode canvas; letting the viewer (which owns the scroll
  container) measure and feed a `VirtualViewport` keeps the renderer pure and
  input-driven.
- **Code-splitting the FESM (esbuild `splitting`)** to make the PDF chunk physically
  separate — would change the single-FESM APF shape the clean-room/linker story
  (ADR 0013/0016/0019) depends on; too much packaging risk for one performance story.
  Deferred as a possible follow-up.
- **A standalone Node benchmark CLI** (`node -r @swc-node/register`) — the engine's
  `jsonata` default import is not callable under `@swc-node/register` (an ESM/CJS
  interop gap; the fixture generator only ever uses pre-resolved goldens), so the
  benchmark runs under Vitest/Vite, where JSONata resolves correctly.
