# @rendara/report-viewer

## 1.0.0

### Major Changes

- Rendara Reports **v1.0.0** — first stable release (E10-S7).

  The Template JSON contract and the viewer's public API are now **stable** and
  governed by semver:

  - `@rendara/report-schema` — framework-agnostic Template JSON types, generated
    JSON Schema (`schemaVersion` `1.0.0`), ajv-backed `validate()`/`parse()`,
    forward-only `migrate()` runner, and the canonical golden fixtures. Dual
    ESM+CJS, no Angular — usable in any Node backend.
  - `@rendara/report-viewer` — the embeddable `<rdr-report-viewer>` standalone
    Angular component (engine + renderer + schema bundled in): paginated
    WYSIWYG rendering, toolbar (print, PDF export, zoom, page navigation,
    watermark, search, thumbnails), theming via `--rdr-*` CSS custom properties
    with style isolation, localization + RTL, virtualized large reports,
    WCAG 2.2 AA output semantics, and a sandboxed (no `eval`) JSONata binding
    engine. Angular peer range `>=20`.

  From this release on: breaking changes to either package bump the **major**;
  changes to the Template JSON contract bump `schemaVersion` and ship a
  migration so older templates keep loading (see `docs/schema-versioning.md`).
  Upgrade and integration guidance lives in `docs/guides/upgrading.md`.

### Minor Changes

- db001dd: Internationalization & RTL (E10-S2). The viewer now renders reports **right-to-left**
  when the effective locale is RTL: direction is derived from `config.locale`
  (falling back to the template's `metadata.locale`) via the new engine
  `textDirection(locale)` helper — no schema change (ADR 0021). RTL is applied in the
  shared renderer's pure view-model and is fully additive: the page sheet gets
  `dir="rtl"`, un-aligned text right-aligns, and data-table columns mirror across the
  table width, while LTR output — and every existing visual-regression baseline —
  stays byte-identical. Locale-aware `Intl` formatting (currency/number/percent/date)
  already flowed end-to-end; this adds Arabic/German fixture coverage and a committed
  RTL golden render. No breaking change: reports keep rendering LTR unless the locale
  is RTL.
- cf16b5d: Performance & budgets (E10-S3). The viewer now **virtualizes large reports** in its
  continuous scroll view: every page slot still reserves its space (scroll height,
  page positions, scroll spy, search and print are unchanged), but only the pages near
  the viewport mount their per-page renderer — so a 10k-row report stays responsive.
  Virtualization is opt-in in the shared renderer (`ReportDocument`'s new
  `virtualizePages`/`virtualViewport` inputs, default off) and never touches pagination
  correctness (the paginator's output is unchanged — it only decides which pages to
  paint). The default **PDF exporter is now lazy-loaded** via a dynamic `import()`, so
  its ~1k-line code path is out of the component's eager load path and fetched only on
  the first export. Two CI budgets now guard regressions: a 10k-row **render-time
  benchmark** (`pnpm perf:bench`) and a **gzipped bundle-size budget** on the packaged
  viewer (see ADR 0022). No breaking change; no schema change.
- 7ce0d65: Widen the Angular peer-dependency range for version tolerance (E9-S2). The
  `@angular/core` and `@angular/cdk` peers now accept `>=20.0.0` (tested against
  Angular 20–22), so the package installs into a host app's existing Angular
  version without a peer conflict; Angular stays a peer and is never bundled. The
  package is verified side-effect-free (tree-shakes away when unreferenced),
  single-entry-point, and SSR-safe.

### Patch Changes

- e4fe961: Accessibility hardening for the viewer output (E10-S1, WCAG 2.2 AA). The rendered
  report is now **semantically structured** for assistive tech: data tables carry ARIA
  table semantics (`role="table"`/`row`/`columnheader`/`cell` with an accessible name)
  and each page is a labelled `role="group"` ("Page N") — attribute-only, so the
  rendered pixels and every visual-regression baseline are unchanged (ADR 0020). The
  thumbnail rail's decorative mini-renders are hidden from assistive tech, so a screen
  reader reads the report once, not once per thumbnail. The secondary/muted text token
  was darkened (`#6b7280` → `#5f6672`) so it meets WCAG AA contrast on the grey
  feedback-state backdrop, not just on white. No API or runtime behaviour change. An axe
  CI gate (`.github/workflows/a11y.yml`) now scans the viewer at zero violations; see
  `docs/testing/accessibility.md`.
- f6adff9: Fix the published viewer bundle so it runs in a consumer's AOT build (E9-S4).
  `tools/bundle-viewer.mjs` now bundles the inlined FESM with esbuild
  `charset: 'utf8'`, keeping the Angular partial-declaration calls
  (`ɵɵngDeclareComponent`, …) as real Unicode. esbuild previously escaped `ɵ` to
  `\uXXXX`, and because the Angular Linker decides whether to process a file by
  testing for the literal `ɵɵngDeclare` substring, it skipped the package entirely
  — any consumer hit "JIT compiler unavailable" at runtime. This was surfaced by
  `apps/viewer-demo`, which now consumes the **built** package (not workspace
  source) and proves the integration end-to-end: it renders a report from
  template + data and demonstrates the `rendered` / `pageChange` / `error` outputs,
  print and export. The viewer's public API is unchanged.
- 3d091e7: Document the viewer's theming API and style-isolation guarantees (E9-S5). The
  README now catalogs both `--rdr-*` token families — the `--rdr-viewer-*` chrome
  tokens and the renderer's `--rdr-*` content tokens — with defaults and a
  `[theme]` example, states the isolation guarantees (emulated encapsulation means
  no leak-out; inline styles + a reset keep a host's ordinary cascade out of the
  report), and documents the content-only Shadow-DOM opt-in via the renderer's
  `<rdr-report-surface>` for hostile-CSS environments. No API or runtime behaviour
  change. See ADR 0017.
- 68b45d3: Add consumer docs for the viewer (E9-S6): a copy-pasteable **quick-start** in the
  package README (install + a minimal standalone `rdr-report-viewer` integration with
  typed `rendered`/`error` handlers), a generated **TypeDoc input/output reference**
  (`pnpm docs:build` → `dist/docs/report-viewer`, the README as its landing page, wired
  as the `report-viewer:build-docs` Nx target and gated in CI), the Storybook file
  called out as the documented viewer-state gallery, and a seeded, Changesets-versioned
  `CHANGELOG.md`. A `docs-consistency` test uses `reflectComponentType` to keep the
  README's selector/inputs/outputs in sync with the component. No API or runtime
  behaviour change. See ADR 0018.
- Updated dependencies [e073a4f]
- Updated dependencies [9d449e6]
- Updated dependencies [e2c6e3a]
- Updated dependencies [d6cc3a1]
- Updated dependencies
  - @rendara/report-schema@1.0.0
  - @rendara/report-engine@0.0.1
  - @rendara/report-renderer@0.0.1

This changelog is generated by [Changesets](https://github.com/changesets/changesets):
each release consumes the changesets added in its PRs (`pnpm changeset`) and, on
`pnpm release:version`, prepends a version entry here. **Newest releases appear at the
top**, above the pre-release note below.

## 0.0.0 — pre-release development

The package has not been published yet (current version `0.0.0`); it is being built
epic-by-epic. The milestones that shaped today's public API and behaviour:

- **Public component API (E7-S1):** the brief-§8 inputs (`template`, `data`, `config`,
  `theme`) and outputs (`rendered`, `pageChange`, `error`), fully typed.
- **Render pipeline (E7-S2):** one validate → bind → paginate → render pass over the
  shared engine + renderer; failures surface through `(error)`, never thrown.
- **Zoom & navigation (E7-S3 / E7-S4)** and **loading / empty / error states (E7-S5).**
- **Configurable toolbar (E8-S1):** per-button show/hide plus a host custom-action slot.
- **Print (E8-S2)**, **Export PDF** through a swappable `PdfExporter` (E8-S3), and
  **Watermark (E8-S4).**
- **Download source (E8-S5)**, **in-report Find (E8-S6)**, and an **optional thumbnail
  rail (E8-S7).**
- **Packaging & integration (E9):** Angular Package Format build with
  engine/renderer/schema bundled in (E9-S1); wide Angular peers `>=20` with
  tree-shake + SSR safety (E9-S2); real integration proof in `viewer-demo` (E9-S4);
  documented theming & style isolation (E9-S5); and these usage docs — README
  quick-start, TypeDoc API reference, Storybook stories and this changelog (E9-S6).

Once the first release is cut (`pnpm release:version`), generated version entries will
appear above this note.
