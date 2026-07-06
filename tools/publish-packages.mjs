/**
 * Real npm publish for the two publishable packages (E10-S7).
 *
 * Publishing here is deliberately NOT `changeset publish`: the source lib dirs
 * carry `workspace:*` deps and no build output. What actually ships are the
 * verified **dist** artifacts —
 *
 *   * `dist/libs/report-schema`  (framework-agnostic dual ESM+CJS, ADR 0015)
 *   * `dist/libs/report-viewer`  (APF, engine/renderer/schema inlined, ADR 0013)
 *
 * — whose package.json versions are inherited from the source libs at build
 * time. So the flow is: `changeset version` (release PR) → this script builds
 * through the pack gates and publishes the dists. See ADR 0026.
 *
 * What it does, in order:
 *   1. Release-readiness checks (fail fast, before any build):
 *        - no unconsumed changeset files (the release PR must have run
 *          `pnpm release:version`);
 *        - each package's CHANGELOG.md heads with `## <package.json version>`;
 *        - repository metadata present (npm provenance requires it).
 *   2. Runs the pack gates — `nx run report-schema:pack` / `report-viewer:pack`
 *      — which build the dists and run every packaging verification
 *      (verify-*-pack/-node/-treeshake/-budget), then asserts dist version ===
 *      source version.
 *   3. `npm publish <dist> --access public` for each package **not already on
 *      the registry at that version** (already-published versions are skipped,
 *      so a re-run of the publish workflow is a green no-op). `--provenance`
 *      is added automatically on GitHub Actions.
 *   4. Creates the release git tags (`@rendara/report-schema@x.y.z`, …) for
 *      what it published; the CI workflow pushes them.
 *
 * `--dry-run` runs steps 1–2 fully, then passes `--dry-run` to `npm publish`
 * and skips tagging — this is the PR gate (`pnpm release:dry-run`). The real
 * publish (`pnpm release:publish`) runs from CI on main with NPM_TOKEN auth
 * (locally it would use your `npm login`).
 *
 * Exits non-zero with a readable message on the first failed check.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = join(fileURLToPath(import.meta.url), '..', '..');
const dryRun = process.argv.includes('--dry-run');
const onCi = process.env.GITHUB_ACTIONS === 'true';

const PACKAGES = [
  { project: 'report-schema', dir: join(workspaceRoot, 'libs', 'report-schema') },
  { project: 'report-viewer', dir: join(workspaceRoot, 'libs', 'report-viewer') },
].map((p) => ({
  ...p,
  distDir: join(workspaceRoot, 'dist', 'libs', p.project),
  pkg: JSON.parse(readFileSync(join(p.dir, 'package.json'), 'utf8')),
}));

const die = (message) => {
  console.error(`publish-packages FAILED:\n  ✗ ${message}`);
  process.exit(1);
};

// `shell: true` lets Windows resolve `npm`/`pnpm` → `.cmd` via PATHEXT.
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: workspaceRoot, encoding: 'utf8', shell: true, ...opts });

// --- 1. Release readiness ----------------------------------------------------

// The release PR must have consumed every changeset (`pnpm release:version`);
// publishing with pending changesets would ship versions that don't include them.
const pending = readdirSync(join(workspaceRoot, '.changeset')).filter(
  (f) => f.endsWith('.md') && f !== 'README.md',
);
if (pending.length > 0) {
  die(`Unconsumed changesets found (run \`pnpm release:version\` first): ${pending.join(', ')}`);
}

for (const { pkg, dir } of PACKAGES) {
  if (pkg.private) die(`${pkg.name} is marked private — refusing to publish`);
  if (!pkg.repository?.url) {
    die(`${pkg.name} has no "repository" metadata (required for npm provenance)`);
  }
  // The CHANGELOG's newest entry must match the version being published — the
  // proof that `changeset version` ran for this version and its notes shipped.
  const changelog = join(dir, 'CHANGELOG.md');
  if (!existsSync(changelog)) die(`${pkg.name} has no CHANGELOG.md`);
  const head = /^## (\d+\.\d+\.\d+)$/m.exec(readFileSync(changelog, 'utf8'))?.[1];
  if (head !== pkg.version) {
    die(
      `${pkg.name} CHANGELOG.md heads with "${head ?? '(no version heading)'}" ` +
        `but package.json says ${pkg.version} — run \`pnpm release:version\``,
    );
  }
}

// --- 2. Build through the pack gates ------------------------------------------

for (const { project, distDir, pkg } of PACKAGES) {
  console.log(`publish-packages: building + verifying ${pkg.name} (nx run ${project}:pack) …`);
  run('pnpm', ['nx', 'run', `${project}:pack`], { stdio: 'inherit' });

  const dist = JSON.parse(readFileSync(join(distDir, 'package.json'), 'utf8'));
  if (dist.name !== pkg.name) die(`${distDir} built "${dist.name}", expected "${pkg.name}"`);
  if (dist.version !== pkg.version) {
    die(`${pkg.name} dist is ${dist.version} but source is ${pkg.version} — stale build?`);
  }
  if (!dist.repository?.url) {
    die(`${pkg.name} dist package.json lost the "repository" metadata`);
  }
}

// --- 3. Publish what the registry doesn't have yet -----------------------------

/** Is name@version already on the registry? (E404 = no; other failures = unknown) */
function onRegistry(name, version) {
  try {
    return run('npm', ['view', `${name}@${version}`, 'version']).trim() === version;
  } catch (e) {
    const text = `${e.stderr ?? ''}${e.stdout ?? ''}${e.message ?? ''}`;
    if (/E404|404 Not Found/i.test(text)) return false;
    if (dryRun) {
      console.warn(`  (registry check for ${name}@${version} failed — continuing in dry-run)`);
      return false;
    }
    die(`could not check the registry for ${name}@${version}: ${text.slice(0, 300)}`);
  }
}

const published = [];
for (const { distDir, pkg } of PACKAGES) {
  const spec = `${pkg.name}@${pkg.version}`;
  if (onRegistry(pkg.name, pkg.version)) {
    console.log(`publish-packages: ${spec} is already on the registry — skipping.`);
    continue;
  }
  const args = ['publish', distDir, '--access', 'public'];
  if (dryRun) args.push('--dry-run');
  // Provenance links the published tarball to this repo + workflow run; it only
  // works on CI with OIDC (id-token: write) and a public repo. Set
  // RENDARA_NO_PROVENANCE=1 to publish without it (e.g. from a private repo).
  if (onCi && !dryRun && process.env.RENDARA_NO_PROVENANCE !== '1') args.push('--provenance');
  console.log(`publish-packages: npm ${args.join(' ')} …`);
  run('npm', args, { stdio: 'inherit' });
  published.push(spec);
}

// --- 4. Tag what was actually published ----------------------------------------

if (!dryRun) {
  for (const spec of published) {
    const exists = run('git', ['tag', '--list', spec]).trim() === spec;
    if (exists) {
      console.log(`publish-packages: tag ${spec} already exists — skipping.`);
      continue;
    }
    run('git', ['tag', spec]);
    console.log(`publish-packages: tagged ${spec}`);
  }
}

if (published.length === 0) {
  console.log('publish-packages: nothing to publish — every version is already on the registry.');
} else {
  console.log(
    `publish-packages ${dryRun ? 'DRY-RUN' : ''} OK — ${published.join(', ')} ` +
      (dryRun
        ? 'passed readiness checks, pack gates, and `npm publish --dry-run`.'
        : 'published to npm and git-tagged (push tags with `git push origin --tags`).'),
  );
}
