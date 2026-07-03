# Performance & budgets

Rendara Reports must keep large reports responsive and ship a small embeddable
viewer (brief §7, §9). This document records the E10-S3 performance work: page
virtualization, the render-time benchmark, the viewer bundle-size budget, and the
lazy-loaded PDF exporter — plus how to run and update each gate. The design
rationale lives in [ADR 0022](../adr/0022-performance-virtualization-benchmark-budgets.md).

## Page virtualization (large tables stay fast)

A large data table paginates — deterministically — to hundreds of pages. Painting
every page's full DOM in the viewer's continuous scroll view is wasteful, so the
shared `ReportDocument` **virtualizes at the page level**:

- Every page **slot** stays in the DOM (a cheap, correctly sized box with
  `data-page-number` and per-page ARIA), so the scroll height, page positions,
  scroll spy, in-report search and print mirror are all unchanged.
- Only the expensive per-page renderer is mounted, and only for pages inside — or
  within an overscan of — the viewport (`visiblePageWindow` in
  `libs/report-renderer/src/lib/document-view-model.ts`).
- The **current page is always mounted**, so navigation/search targets exist before
  a scroll settles.
- It is **opt-in** (`virtualizePages`, default off) and continuous-layout only, so
  the designer canvas, the print mirror and the thumbnail rail are byte-stable. The
  viewer measures the live viewport (`viewer-virtualization.ts`) on scroll, on
  resize, and after each render.

Crucially, virtualization only chooses **which already-paginated pages to mount** —
the paginator's page count and content are untouched, so **pagination stays
correct** at any scale. That invariant is pinned deterministically by the engine's
`performance.spec.ts` (10k pre-resolved rows: every row placed once, header repeated,
grand total last).

## Render-time benchmark (10k-row budget)

`libs/report-renderer/src/lib/render-benchmark.spec.ts` runs the viewer's render
pipeline — **bind → resolve → paginate**, plus rendering one page — over a
**10,000-row** grouped table and enforces a render-time budget. It:

- warms up once, then compares the **minimum** of several runs (the least-perturbed
  measurement) to a **generous** budget, so it tolerates shared-runner jitter while
  still catching an order-of-magnitude (e.g. O(n²)) regression;
- also asserts correctness (every row placed once, grand total present, many pages),
  so the budget is measured against genuine work;
- is **gated behind `PERF_BENCH=1`** so it never slows the normal unit suite.

Run it locally:

```bash
pnpm perf:bench                      # default: 10k rows, 5 iterations, 12 s budget
PERF_BUDGET_MS=8000 pnpm perf:bench  # tighten the budget
PERF_ROWS=50000 pnpm perf:bench      # stress a larger fixture
```

CI runs exactly this via `.github/workflows/perf.yml` (**Performance** →
_Render-pipeline benchmark_), failing the build on a regression.

> **Why the budget is generous.** JSONata resolution of 10k rows is the dominant
> cost (a couple of seconds locally), CI runners are meaningfully slower, and the
> gate exists to catch a regression _of a different order_, not small deltas. Raise
> or lower it deliberately via `PERF_BUDGET_MS`.

## Viewer bundle-size budget

`tools/verify-viewer-budget.mjs` measures the built, self-contained viewer FESM's
**gzipped** size and fails over a budget (**65 KB gzip** by default; override with
`VIEWER_BUNDLE_BUDGET_GZIP_KB`). Gzip is the transfer size a host ships and is
deterministic, so the budget is tight enough to catch a real regression (a heavy
dependency, a lost tree-shake) with modest headroom.

It is wired into the `report-viewer:pack` target, so the existing **Publishable
viewer build** job in `.github/workflows/release.yml` enforces it alongside the
pack + tree-shake gates:

```bash
nx run report-viewer:pack            # build → bundle → pack + tree-shake + budget
node tools/verify-viewer-budget.mjs  # budget only (needs a prior `nx run report-viewer:bundle`)
```

When an intentional, reviewed change grows the bundle, bump the default budget in
`tools/verify-viewer-budget.mjs`.

## Lazy-loaded PDF exporter

The default PDF exporter and the renderer's ~1k-line PDF byte path behind it are the
viewer's heaviest optional feature. The component no longer imports them statically:
`onExportConfirm` does `await import('./default-pdf-exporter')`, so the PDF path is
out of the eager module graph and fetched only on the first export (a host that
injects its own `pdfExporter`, or never exports, never loads it). `lazy-pdf-exporter.spec.ts`
guards the boundary at the source level.

> **Note.** ng-packagr emits a single FESM (ADR 0013), so the dynamic `import()` is
> preserved but the PDF code is still inlined in that one file — the published bundle
> size is ~unchanged. The win is deferred evaluation and consumer-side
> splittability, not a smaller FESM.
