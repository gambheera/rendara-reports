/**
 * Visual-baseline completeness guard for the comprehensive regression gate (E10-S6).
 *
 * The story requires "one comprehensive visual gate before release" — every golden
 * across screen/print/zoom/RTL snapshotted and green. A `playwright test` run only
 * proves the goldens it *finds a baseline for*; a spec added without a committed
 * baseline would silently fall out of the gate (a false green). This guard closes
 * that hole: it derives the **expected** baseline set straight from the specs +
 * the engine matrix and diffs it against what is committed, reporting both
 * **missing** baselines (a golden with no picture to diff against) and **orphan**
 * baselines (a committed picture no spec asks for). See
 * docs/testing/visual-regression.md and docs/adr/0025-comprehensive-visual-gate.md.
 *
 * Expected set = for every `toHaveScreenshot('<name>.png')` in
 * `apps/visual-e2e/e2e/*.visual.spec.ts`, one `-<engine>-<platform>.png` per engine
 * declared in `playwright.visual.config.mts`. Nothing is hard-coded, so the guard
 * self-updates as goldens/engines change and never drifts from the specs.
 *
 * Canonical baselines are Linux-only and CI-generated (ADR 0001), so the guard
 * defaults to `platform=linux`. On a dev machine, point it at your throwaway local
 * set with `VISUAL_BASELINE_PLATFORM=win32` (or `darwin`) to exercise the logic.
 *
 * Modes:
 *   (default)        Assert the committed set is exactly complete. Exit 1, listing
 *                    every gap, if any baseline is missing or orphaned; else exit 0.
 *   --mode=detect    Classify the committed set for the CI gate and emit `mode=` to
 *                    $GITHUB_OUTPUT: `bootstrap` (nothing seeded yet — gate stays
 *                    green, armed), `strict` (complete — run the diff + determinism
 *                    pass), or exit 1 on a *partial* set (a real error: someone
 *                    committed some baselines but not all, or left an orphan).
 *
 * Run via `pnpm visual:verify-baselines` or `node tools/check-visual-baselines.mjs`.
 */

import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = join(fileURLToPath(import.meta.url), '..', '..');
const e2eDir = join(workspaceRoot, 'apps', 'visual-e2e', 'e2e');
const screenshotsDir = join(e2eDir, '__screenshots__');
const configPath = join(workspaceRoot, 'apps', 'visual-e2e', 'playwright.visual.config.mts');

// Canonical baselines are `-linux.png`; override for a local win32/darwin dry-run.
const platform = process.env.VISUAL_BASELINE_PLATFORM ?? 'linux';
const detectMode = process.argv.includes('--mode=detect');

/**
 * The rendering engines the matrix snapshots each golden on, read from the
 * Playwright config's `projects[].name` so this guard and the config can never
 * disagree about which per-engine baselines must exist (E10-S5 engine matrix).
 */
function readEngines() {
  const config = readFileSync(configPath, 'utf8');
  const engines = [...config.matchAll(/name:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  if (engines.length === 0) {
    console.error(`No engine projects found in ${configPath} — cannot derive the baseline set.`);
    process.exit(1);
  }
  return engines;
}

/**
 * Every `<name>.png` a golden spec asks Playwright to capture. `\s*` spans the
 * common line-wrapped `toHaveScreenshot(\n  'name.png')` form; assertion-based
 * specs (e.g. style-isolation) take no screenshots and simply contribute none.
 */
function readExpectedSnapshots() {
  const specs = readdirSync(e2eDir).filter((f) => f.endsWith('.visual.spec.ts'));
  /** @type {{ spec: string; name: string }[]} */
  const snapshots = [];
  for (const spec of specs) {
    const source = readFileSync(join(e2eDir, spec), 'utf8');
    for (const match of source.matchAll(/toHaveScreenshot\(\s*['"]([^'"]+\.png)['"]/g)) {
      snapshots.push({ spec, name: match[1] });
    }
  }
  return snapshots;
}

/** Every committed baseline PNG for the target platform, as `<spec>/<file>`. */
function readCommittedBaselines() {
  if (!existsSync(screenshotsDir)) return new Set();
  const found = new Set();
  for (const spec of readdirSync(screenshotsDir)) {
    const dir = join(screenshotsDir, spec);
    for (const file of readdirSync(dir)) {
      if (file.endsWith(`-${platform}.png`)) found.add(`${spec}/${file}`);
    }
  }
  return found;
}

const engines = readEngines();
const expectedSnapshots = readExpectedSnapshots();

// Fan each `<spec>, <name>.png` out across the engine matrix into the exact
// committed path Playwright's snapshotPathTemplate produces:
// __screenshots__/<spec>/<stem>-<engine>-<platform>.png
const expected = new Set();
for (const { spec, name } of expectedSnapshots) {
  const stem = name.replace(/\.png$/, '');
  for (const engine of engines) {
    expected.add(`${spec}/${stem}-${engine}-${platform}.png`);
  }
}

const committed = readCommittedBaselines();
const missing = [...expected].filter((key) => !committed.has(key)).sort();
const orphans = [...committed].filter((key) => !expected.has(key)).sort();
const present = expected.size - missing.length;

const summary =
  `${expectedSnapshots.length} golden snapshots × ${engines.length} engines ` +
  `(${engines.join(', ')}) = ${expected.size} expected \`-${platform}\` baselines; ` +
  `${present} present, ${missing.length} missing, ${orphans.length} orphan.`;

function reportGaps() {
  if (missing.length > 0) {
    console.error(`\nMissing baselines (${missing.length}):`);
    for (const key of missing) console.error(`  - ${key}`);
  }
  if (orphans.length > 0) {
    console.error(`\nOrphan baselines (${orphans.length}) — committed but no spec captures them:`);
    for (const key of orphans) console.error(`  - ${key}`);
  }
}

function emitMode(mode) {
  const out = process.env.GITHUB_OUTPUT;
  if (out) appendFileSync(out, `mode=${mode}\n`);
  console.log(`mode=${mode}`);
}

if (detectMode) {
  // Classify the committed set for the CI gate. Bootstrap and strict are the only
  // clean states; anything in between is a genuine error a human must resolve.
  if (present === 0 && orphans.length === 0) {
    console.log(summary);
    console.log(
      'No canonical baselines committed yet — visual gate is ARMED BUT UNSEEDED. ' +
        'Commit the `-linux.png` set from the `cross-browser-visual` artifact to activate it.',
    );
    emitMode('bootstrap');
    process.exit(0);
  }
  if (missing.length === 0 && orphans.length === 0) {
    console.log(summary);
    emitMode('strict');
    process.exit(0);
  }
  console.error(`Partial baseline set — the gate cannot classify it.\n${summary}`);
  reportGaps();
  console.error(
    '\nEither reseed the full set (commit every `-linux.png` from the ' +
      '`cross-browser-visual` artifact) or remove the orphans.',
  );
  process.exit(1);
}

// Default (assert) mode: the committed set must be exactly complete.
if (missing.length === 0 && orphans.length === 0) {
  console.log(`visual baselines OK — ${summary}`);
  process.exit(0);
}

console.error(`visual baseline check FAILED — ${summary}`);
reportGaps();
console.error(
  '\nRegenerate baselines in the canonical Linux environment (`pnpm visual:update`, ' +
    'or the `cross-browser-visual` CI artifact) and commit them with an explanation ' +
    '(brief §9: no unreviewed pixel diffs). Run locally against your throwaway set ' +
    'with VISUAL_BASELINE_PLATFORM=win32.',
);
process.exit(1);
