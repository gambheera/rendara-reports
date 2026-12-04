/**
 * Bundle-size budget gate for `@rendara/report-viewer` (E10-S3).
 *
 * The story requires the viewer's bundle size to be **enforced in CI**, with
 * regressions failing the build (brief §7/§9 performance budgets — the embedded
 * viewer must stay small in host apps). This measures the built, self-contained
 * FESM2022 bundle (engine + renderer + schema inlined by `bundle-viewer.mjs`) and
 * fails if its **gzipped** size — the transfer size a host actually ships — exceeds
 * the budget.
 *
 * Gzip (not raw) is the meaningful number, and it is deterministic (same build →
 * same bytes → same compressed size, no runner variance), so the budget can be
 * tight enough to catch a real regression — e.g. accidentally pulling a heavy
 * dependency into the bundle — while leaving modest headroom for legitimate growth.
 * Override the budget with `VIEWER_BUNDLE_BUDGET_GZIP_KB` when an intentional,
 * reviewed increase lands.
 *
 * Run after the bundle step via `nx run report-viewer:pack`, or directly with
 * `node tools/verify-viewer-budget.mjs` (needs a prior `nx run
 * report-viewer:bundle`). Exits non-zero with a readable message on failure.
 */

import { gzipSync } from 'node:zlib';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Gzipped-size budget for the FESM, in KiB. Raised from 65 -> 72 KiB in ADR 0027
// when schema 1.1.0 + engine/SVG/PDF chart rendering landed (~65.3 KB gzip with
// zero external chart deps), preserving ~10% headroom to catch real regressions
// (a heavy dep, a lost tree-shake). Bump deliberately (with review) when a real
// feature grows the bundle — the override env var is for CI experiments.
const BUDGET_GZIP_KB = Number(process.env.VIEWER_BUNDLE_BUDGET_GZIP_KB ?? 72);

// Fixed max compression so the measured number is reproducible across machines.
const GZIP_LEVEL = 9;

const workspaceRoot = join(fileURLToPath(import.meta.url), '..', '..');
const viewerFesm = join(
  workspaceRoot,
  'dist',
  'libs',
  'report-viewer',
  'fesm2022',
  'rendara-report-viewer.mjs',
);

if (!existsSync(viewerFesm)) {
  console.error(
    `No bundled FESM at ${viewerFesm}. Run \`nx run report-viewer:bundle\` first ` +
      '(or use `nx run report-viewer:pack`).',
  );
  process.exit(1);
}

const bytes = readFileSync(viewerFesm);
const rawKb = bytes.length / 1024;
const gzipKb = gzipSync(bytes, { level: GZIP_LEVEL }).length / 1024;

if (gzipKb > BUDGET_GZIP_KB) {
  console.error(
    `viewer bundle-size budget EXCEEDED: @rendara/report-viewer FESM is ` +
      `${gzipKb.toFixed(1)} KB gzip (${rawKb.toFixed(1)} KB raw), over the ` +
      `${BUDGET_GZIP_KB} KB gzip budget.\n` +
      '  Investigate what grew the bundle (a new/heavy dependency, a lost tree-shake, ' +
      'or eagerly importing a lazy-loaded path). If the growth is intentional and ' +
      'reviewed, raise the budget in tools/verify-viewer-budget.mjs.',
  );
  process.exit(1);
}

console.log(
  `viewer bundle-size budget OK — @rendara/report-viewer FESM is ` +
    `${gzipKb.toFixed(1)} KB gzip (${rawKb.toFixed(1)} KB raw), within the ` +
    `${BUDGET_GZIP_KB} KB gzip budget (${(BUDGET_GZIP_KB - gzipKb).toFixed(1)} KB headroom).`,
);
