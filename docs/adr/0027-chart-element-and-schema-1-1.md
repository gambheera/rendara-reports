# ADR 0027 — Native `chart` element (`@rendara/report-schema@1.1.0`) with zero-dependency SVG & vector PDF rendering

- **Status:** Accepted
- **Date:** 2026-12-04
- **Story:** Post-v1 · Report Designer & Viewer Charts Facility

## Context

Users authoring analytical, financial, and operational reports in the Report Designer need first-class charts (Bar, Horizontal Bar, Line, Area, Pie, Donut) that work both with inline static series and with dynamic JSON array bindings (`invoice.lineItems` or root-array `$`), while obeying Rendara Reports' core architectural rules:

1. **Template JSON is a versioned contract (`AGENTS.md` Hard Rule 5).** Adding a new `TemplateElement` discriminant requires bumping `schemaVersion` (`1.0.0` → `1.1.0`) and providing an automatic forward migration in `libs/report-schema/src/lib/migrate.ts`.
2. **No `eval` or `new Function` (`AGENTS.md` Hard Rule 1).** All dynamic category and value expressions must evaluate strictly through the sandboxed JSONata engine in `libs/report-engine`.
3. **Light, style-isolated Viewer footprint (`AGENTS.md` Hard Rule 2 & ADR 0022).** Third-party charting packages (Chart.js, ECharts, D3) add 60–300 KB gzipped, rely on `<canvas>` or live DOM measurement (breaking headless HTML serialization and SSR), and cannot emit selectable vector primitives into the client-side PDF writer (`ADR 0012`).

## Decision

1. **Bump `@rendara/report-schema` to `1.1.0` with `ChartElement` (`type: 'chart'`).**
   - Supported `chartType`s: `'bar' | 'horizontalBar' | 'line' | 'area' | 'pie' | 'donut'`.
   - Curated `palette`s: `'indigo' | 'vibrant' | 'ocean' | 'emerald' | 'amber' | 'slate'`.
   - Dual data model: inline `dataPoints?: readonly { label: string; value: number }[]` and/or dynamic `source?: { arrayExpr: string; categoryExpr: string; valueExpr: string; valueFormat?: string | null }` (at least one required semantically by `validateElement`).
   - Add `migrate_1_0_0_to_1_1_0` in `libs/report-schema/src/lib/migrate.ts` so every `0.9.0` and `1.0.0` template migrates cleanly forward to `1.1.0`.
2. **Resolve chart series in `libs/report-engine` (`resolveChart`).**
   - Evaluates `source.arrayExpr` over the Data JSON root and resolves `categoryExpr` / `valueExpr` per item with `$` bound to the row via the existing sandboxed JSONata `evaluate()` + `Intl` `formatValueDetailed()` pipeline, emitting structured `Diagnostic`s (`chartCategory` / `chartValue`) on missing or non-numeric values.
3. **Pure SVG + vector PDF geometry in `libs/report-renderer` (`buildChartContent`).**
   - Computes deterministic coordinates (`ChartContentView`, `kind: 'chart'`) in natural box pixels with zero external dependencies.
   - `ReportRenderer` and `serializePageToHtml` paint accessible inline `<svg class="rdr-chart" role="img">` primitives (escaping all text/attributes per `ADR 0023`).
   - `PdfPage.polygon` + `writeChart` in `libs/report-renderer/src/lib/pdf/` draw matching vector axes, gridlines, bars, polylines, translucent area fills, pie/donut sectors, and Helvetica labels directly into client-side PDF exports.
4. **Raise the viewer FESM gzip budget from `65 KB` to `72 KB` (`tools/verify-viewer-budget.mjs`).**
   - Inlining schema `1.1.0`, `resolveChart`, SVG chart layout, and vector PDF chart export brings the self-contained viewer FESM to `~65.3 KB` gzipped (`+6.5 KB` total with zero external dependencies), preserving `~10%` CI headroom to catch accidental heavy dependencies.
5. **Authoring UX in `apps/designer`.**
   - Add a **Charts** section (`Bar Chart`, `Line Chart`, `Pie Chart`, `Donut Chart`) in the left Insert bar, array drag-to-bind support on the canvas, live preview via `BindingPreviewService.resolvedCharts`, and a full **Chart** + **Appearance** inspector in the Properties panel.

## Consequences

- **+** Identical WYSIWYG chart output across Designer canvas, Preview Mode, `@rendara/report-viewer` (emulated and Shadow DOM), headless HTML snapshots, `@media print`, and client-side vector PDF export.
- **+** Zero new npm runtime dependencies and zero `eval` / `new Function`.
- **+** Existing `0.9.0` and `1.0.0` templates continue to load seamlessly via `migrate()`.
- **−** Advanced statistical chart features (stacked multi-series, logarithmic scales, interactive hover tooltips) are intentionally out of scope for this lightweight pure-SVG layout engine and can be layered onto `ChartElement` in future minor schema revisions if needed.

## Alternatives considered

- **Chart.js / ECharts / Vega-Lite** — rejected: `<canvas>` rendering breaks SSR/headless HTML serialization and vector PDF export, and exceeds the viewer bundle budget by 2–5×.
- **Encoding charts inside `ImageElement` `data:image/svg+xml` strings** — rejected: prevents dynamic JSONata data binding in `@rendara/report-viewer` at render time and omits charts from vector PDF export.
