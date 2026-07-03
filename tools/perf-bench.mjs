/**
 * Cross-platform launcher for the render-pipeline performance benchmark (E10-S3).
 *
 * The benchmark is a Vitest spec (`libs/report-renderer/src/lib/render-benchmark.spec.ts`)
 * gated behind `PERF_BENCH=1` so it never slows the normal renderer unit suite. This
 * launcher sets that flag portably (the repo avoids `cross-env`; npm scripts can't
 * set inline env vars on Windows) and runs Vitest against just that file, with
 * coverage off (a single-file run can't meet the project coverage thresholds).
 *
 * Budget/knobs pass straight through the environment: e.g.
 * `PERF_BUDGET_MS=8000 pnpm perf:bench`. Exits non-zero when the benchmark's budget
 * or correctness assertions fail, so CI's perf gate fails the build on a regression.
 */

import { spawnSync } from 'node:child_process';

const result = spawnSync(
  'npx',
  [
    'nx',
    'test',
    'report-renderer',
    '--skip-nx-cache',
    '--',
    '--coverage=false',
    'render-benchmark',
  ],
  {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, PERF_BENCH: '1' },
  },
);

process.exit(result.status ?? 1);
