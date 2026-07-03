---
'@rendara/report-viewer': minor
---

Performance & budgets (E10-S3). The viewer now **virtualizes large reports** in its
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
