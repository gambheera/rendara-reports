// Single-page DOM renderer component (E4-S1, content in E4-S2): one engine page
// model -> an absolutely-positioned DOM page at a given zoom, with each element's
// text/shape/image content painted from the source template + resolved bindings.
export * from './lib/report-renderer/report-renderer';

// Multi-page document renderer component (E4-S4): paints a whole PaginatedDocument
// (N pages) at one resolved zoom (fit-width/fit-page/%), single or continuous.
export * from './lib/report-document/report-document';

// Opt-in Shadow-DOM render surface (E4-S5): wraps ReportDocument in a real shadow
// root so hostile host CSS (incl. !important) cannot reach the report and the
// renderer cannot leak styles back into the host.
export * from './lib/report-surface/report-surface';

// Style isolation & theming (E4-S5): the shared CSS reset, the page/document
// chrome, and the `--rdr-*` theme tokens — the single style source for the
// components, the shadow surface, and the visual fixtures.
export * from './lib/renderer-styles';

// Pure, framework-agnostic page view-model + shared inline-style helpers + the
// per-type content views and `sanitizeImageUrl`: the single layout->style->content
// source for the component and the headless serializer (E4-S1/E4-S2).
export * from './lib/page-view-model';
export * from './lib/chart-view-model';

// Pure document view-model + zoom resolution (E4-S4): the N-page model and the
// fit-width/fit-page/% -> scale-factor math shared by the component and serializer.
export * from './lib/document-view-model';

// Headless page->HTML serializer driving visual-regression snapshots without
// Angular (E4-S1/E4-S2/E4-S4).
export * from './lib/serialize-page-html';

// Design-mode selection-anchor directive (E4-S6): applies the additive `data-rdr-*`
// hit-target attribute map to a rendered element/table in design mode, the bridge
// that keeps the component DOM in lock-step with the headless serializer.
export * from './lib/rdr-design-attrs';

// Client-side PDF export (E8-S3): a pure, dependency-free renderer that walks the
// shared page view-model into a selectable-text, vector PDF — the default behind
// the viewer's swappable `PdfExporter` (ADR 0012).
export * from './lib/pdf/render-pdf';
