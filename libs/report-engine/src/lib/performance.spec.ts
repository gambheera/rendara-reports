import { describe, expect, it } from 'vitest';
import type { RendaraTemplate } from '@rendara/report-schema';

import { paginate, type PaginatedDocument } from './paginate';
import type { ResolvedDataTable } from './resolve';

/**
 * Large-data pagination correctness (E10-S3, "viewer virtualizes large tables
 * *while keeping pagination correct*").
 *
 * The wall-clock render-time budget lives in the renderer's `render-benchmark.spec`
 * (gated behind `PERF_BENCH`, since JSONata resolution of 10k rows takes seconds).
 * This spec instead pins the property that must hold at scale — **pagination stays
 * correct for a 10,000-row table** — deterministically and fast: it paginates a
 * *pre-resolved* 10k-row table (no JSONata, so it runs in the normal engine suite
 * in tens of ms) and asserts every source row is placed exactly once and in order,
 * the header repeats on every page, and the single grand total lands last. This is
 * the invariant page virtualization relies on: the paginator produces the same
 * complete, correct page model no matter how many of those pages the viewer chooses
 * to mount.
 */

const ROW_COUNT = 10_000;

/** A4-portrait template with a two-column table whose `amt` column has a grand total. */
function perfTemplate(): RendaraTemplate {
  return {
    schemaVersion: '1.0.0',
    metadata: {
      name: 'Perf',
      id: 'fixture-perf-10k',
      createdAt: '2026-07-02T00:00:00.000Z',
      locale: 'en-US',
    },
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, right: 15, bottom: 20, left: 15 },
      units: 'mm',
      defaultFont: { family: 'Inter', sizePt: 10 },
      background: null,
    },
    header: { elements: [] },
    body: {
      elements: [
        {
          id: 'el_perf_tbl',
          type: 'dataTable',
          frame: { xMm: 15, yMm: 20, wMm: 180, hMm: null },
          source: { arrayExpr: 'items' },
          columns: [
            { key: 'name', header: 'Name', cell: { expr: '$.name' }, widthMm: 120 },
            {
              key: 'amt',
              header: 'Amount',
              cell: { expr: '$.amt', format: 'number:0' },
              footer: { expr: '$sum(items.amt)', format: 'number:0' },
              widthMm: 60,
              align: 'right',
            },
          ],
          repeatHeaderOnEachPage: true,
          keepTogether: false,
          z: 1,
        },
      ],
    },
    footer: { elements: [] },
  };
}

/** A pre-resolved `rowCount`-row table with a grand total on `amt` (no JSONata). */
function bigResolvedTable(rowCount: number): ResolvedDataTable {
  const rows = Array.from({ length: rowCount }, (_, i) => ({
    index: i,
    data: {},
    cells: [
      { columnKey: 'name', value: { raw: `Item ${i}`, formatted: `Item ${i}` } },
      { columnKey: 'amt', value: { raw: i, formatted: String(i) } },
    ],
  }));
  const grandTotal = (rowCount * (rowCount - 1)) / 2;
  return {
    rows,
    columnFooters: [
      { columnKey: 'amt', value: { raw: grandTotal, formatted: String(grandTotal) } },
    ],
    errors: [],
    diagnostics: [],
  };
}

/** Detail-row source indices across the whole document, in page → slice → row order. */
function detailIndices(doc: PaginatedDocument): number[] {
  return doc.pages.flatMap((page) =>
    page.tables.flatMap((t) =>
      t.rows.filter((r) => r.kind === 'detail').map((r) => r.index as number),
    ),
  );
}

describe('paginate — 10k-row large-data correctness (E10-S3)', () => {
  const template = perfTemplate();
  const resolved = bigResolvedTable(ROW_COUNT);
  const doc = paginate(template, new Map([['el_perf_tbl', resolved]]));

  it('spans many pages for a 10k-row table', () => {
    expect(doc.pageCount).toBeGreaterThan(50);
  });

  it('places every source row exactly once, in source order (no rows lost or duplicated)', () => {
    const indices = detailIndices(doc);
    expect(indices).toHaveLength(ROW_COUNT);
    expect(indices).toEqual([...Array(ROW_COUNT).keys()]);
  });

  it('repeats the header at the top of every page', () => {
    doc.pages.forEach((page, index) => {
      const slice = page.tables[0];
      expect(slice.rows[0].kind).toBe('header');
      expect(slice.headerRepeated).toBe(index > 0);
    });
  });

  it('emits the grand total exactly once, on the final page', () => {
    const footerRows = doc.pages.flatMap((page, index) =>
      page.tables.flatMap((t) => t.rows.filter((r) => r.kind === 'columnFooter').map(() => index)),
    );
    expect(footerRows).toHaveLength(1);
    expect(footerRows[0]).toBe(doc.pageCount - 1);
  });

  it('is deterministic — re-paginating the same input yields the same page count', () => {
    const again = paginate(template, new Map([['el_perf_tbl', bigResolvedTable(ROW_COUNT)]]));
    expect(again.pageCount).toBe(doc.pageCount);
  });
});
