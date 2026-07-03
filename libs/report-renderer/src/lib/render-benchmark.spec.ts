import { describe, expect, it } from 'vitest';
import {
  goldenTabularReportTemplate,
  validate,
  type RendaraTemplate,
  type TemplateElement,
} from '@rendara/report-schema';
import {
  paginate,
  resolveDataTable,
  resolveElement,
  type ResolvedDataTable,
} from '@rendara/report-engine';

import { buildPageViewModel } from './page-view-model';
import { serializePageToHtml } from './serialize-page-html';

/**
 * Render-pipeline performance benchmark (E10-S3, story QA: "render-time benchmark
 * for a 10k-row fixture within budget … regressions fail the build").
 *
 * Runs the render pipeline the viewer drives over a **10,000-row** grouped data
 * table and enforces a render-time budget, so an algorithmic regression (an
 * accidental O(n²) in resolution or pagination) fails CI. It times the
 * **data-scaling core** — **bind (resolve) → paginate** — which is the part that
 * grows with the 10k rows and where a regression would surface, plus **rendering a
 * single page** (build page view-model → serialize to HTML), the cost the viewer
 * actually pays per mounted page. It does **not** serialize all 371 pages at once:
 * the viewer virtualizes and only ever renders a small window, so timing a
 * whole-document serialize would measure a headless artifact the product never
 * does. It lives in the renderer because that is the one lib allowed to compose
 * schema + engine **and** the headless serializer (Nx boundaries), and runs under
 * Vitest/Vite so JSONata resolves exactly as in the engine's own specs.
 *
 * It is robust against shared-runner noise: it warms up once, then takes the
 * **minimum** of several iterations (the least-perturbed run) versus a generous
 * budget — enough headroom to tolerate scheduling/GC jitter while still catching a
 * real regression. The knobs are env-overridable (`PERF_ROWS`, `PERF_ITERATIONS`,
 * `PERF_BUDGET_MS`), and `pnpm perf:bench` runs exactly this file.
 *
 * The budget is deliberately generous: JSONata resolution of the 10k rows is the
 * dominant cost (a couple of seconds locally), CI runners are meaningfully slower,
 * and the gate exists to catch a **regression of a different order** (e.g. an
 * accidental O(n²)), not to police small deltas.
 *
 * Because it does real, multi-second work, it is **gated behind `PERF_BENCH=1`** so
 * it does not slow the normal renderer unit suite — `pnpm perf:bench` sets the flag
 * (and CI's perf gate runs exactly that), while `nx test report-renderer` skips it.
 * The deterministic 10k-row *pagination-correctness* check that needs no timing
 * lives in the engine's `performance.spec.ts`, which always runs.
 */

const BENCH_ENABLED = process.env.PERF_BENCH === '1';
const ROW_COUNT = Number(process.env.PERF_ROWS ?? 10_000);
const ITERATIONS = Number(process.env.PERF_ITERATIONS ?? 5);
const BUDGET_MS = Number(process.env.PERF_BUDGET_MS ?? 12_000);

/** Builds `salesReport.rows` in contiguous region blocks so grouping is realistic. */
function buildData(rowCount: number): unknown {
  const regions = ['North', 'South', 'East', 'West'];
  const categories = ['Lighting', 'Furniture', 'Decor', 'Textiles'];
  const perRegion = Math.ceil(rowCount / regions.length);
  const rows = Array.from({ length: rowCount }, (_, i) => {
    const units = (i % 200) + 1;
    const unitPrice = (i % 90) + 10;
    return {
      region: regions[Math.min(regions.length - 1, Math.floor(i / perRegion))],
      product: `Product ${i + 1}`,
      category: categories[i % categories.length],
      units,
      unitPrice,
      revenue: units * unitPrice,
    };
  });
  return { salesReport: { period: 'Q2 2026 (Apr–Jun)', rows } };
}

/** The outcome of one pipeline pass, for both timing and correctness assertions. */
interface PassResult {
  /** Time to bind + resolve tables + paginate the whole 10k-row document (ms). */
  readonly pipelineMs: number;
  /** Time to build + serialize one page's view-model — the per-mounted-page cost (ms). */
  readonly pageRenderMs: number;
  readonly pageCount: number;
  readonly detailRows: number;
  readonly hasGrandTotal: boolean;
  readonly pageHtmlBytes: number;
}

/** Runs one bind → resolve-tables → paginate pass, then renders a single page. */
async function runOnce(template: RendaraTemplate, data: unknown): Promise<PassResult> {
  const options = { locale: template.metadata.locale };
  const elements: readonly TemplateElement[] = [
    ...template.header.elements,
    ...template.body.elements,
    ...template.footer.elements,
  ];

  // --- Data-scaling core: bind every element + resolve every table + paginate. ---
  const start = performance.now();

  const resolvedValues = new Map<string, string>();
  for (const el of elements) {
    if ((el.type === 'text' || el.type === 'image') && el.binding !== undefined) {
      const resolved = await resolveElement(el, data, options);
      resolvedValues.set(el.id, resolved?.formatted ?? '');
    }
  }

  const tables = new Map<string, ResolvedDataTable>();
  for (const el of elements) {
    if (el.type === 'dataTable') {
      tables.set(el.id, await resolveDataTable(el, data, options));
    }
  }
  const doc = paginate(template, tables);

  const pipelineMs = performance.now() - start;

  // --- Per-page render: build + serialize a single (mid-document) page, the cost
  //     the virtualized viewer pays for each page it actually mounts. ---
  const page = doc.pages[Math.floor(doc.pageCount / 2)] ?? doc.pages[0];
  const renderStart = performance.now();
  const pageVm = buildPageViewModel(page, doc.geometry, { template, resolvedValues });
  const pageHtml = serializePageToHtml(pageVm);
  const pageRenderMs = performance.now() - renderStart;

  let detailRows = 0;
  let hasGrandTotal = false;
  for (const p of doc.pages) {
    for (const table of p.tables) {
      for (const row of table.rows) {
        if (row.kind === 'detail') detailRows += 1;
        if (row.kind === 'columnFooter') hasGrandTotal = true;
      }
    }
  }

  return {
    pipelineMs,
    pageRenderMs,
    pageCount: doc.pageCount,
    detailRows,
    hasGrandTotal,
    pageHtmlBytes: pageHtml.length,
  };
}

describe.runIf(BENCH_ENABLED)('render-pipeline benchmark (E10-S3)', () => {
  it(
    `renders a ${ROW_COUNT.toLocaleString()}-row report correctly and within the render-time budget`,
    { timeout: 60_000 },
    async () => {
      const validated = validate(goldenTabularReportTemplate);
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;
      const template = validated.value;
      const data = buildData(ROW_COUNT);

      // Warm up (JIT + first-run allocation) before measuring.
      const warm = await runOnce(template, data);

      const pipelineTimes: number[] = [];
      const pageRenderTimes: number[] = [];
      let last = warm;
      for (let i = 0; i < ITERATIONS; i += 1) {
        last = await runOnce(template, data);
        pipelineTimes.push(last.pipelineMs);
        pageRenderTimes.push(last.pageRenderMs);
      }
      const best = Math.min(...pipelineTimes);
      const worst = Math.max(...pipelineTimes);
      const bestPage = Math.min(...pageRenderTimes);

      // Surface the numbers when run as `pnpm perf:bench`.
      console.log(
        `render-pipeline benchmark: ${ROW_COUNT.toLocaleString()} rows → ${last.pageCount} pages. ` +
          `bind+resolve+paginate: best ${best.toFixed(0)} ms / worst ${worst.toFixed(0)} ms ` +
          `over ${ITERATIONS} runs (budget ${BUDGET_MS} ms). ` +
          `per-page render: best ${bestPage.toFixed(1)} ms (${last.pageHtmlBytes} B/page).`,
      );

      // Correctness: every detail row is placed exactly once across all pages, the
      // grand total renders, and the report spans many pages — so the budget is
      // measured against genuine, correct work (pagination stays correct at scale).
      expect(last.detailRows).toBe(ROW_COUNT);
      expect(last.hasGrandTotal).toBe(true);
      expect(last.pageCount).toBeGreaterThan(50);

      // Budget: the least-perturbed run of the data-scaling pipeline must be within
      // budget (a regression of a different order fails CI).
      expect(best).toBeLessThanOrEqual(BUDGET_MS);
    },
  );
});
