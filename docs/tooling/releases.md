# Releases & commit hygiene (E0-S7)

This repo uses **Changesets** for versioning + CHANGELOGs and **commitlint** for
Conventional Commits, enforced by a **husky** git hook and a CI job. Background
and trade-offs: [ADR 0003](../adr/0003-release-tooling-changesets-commitlint.md).

## Publishable packages

Only two packages are published; Changesets versions **only** these:

| Package | Path |
| --- | --- |
| `@rendara/report-schema` | `libs/report-schema` |
| `@rendara/report-viewer` | `libs/report-viewer` |

They are registered in `pnpm-workspace.yaml` `packages:` so Changesets can
discover them (along with the `private: true` engine/renderer, which Changesets
versions as internal dependencies but never publishes). What ships to npm is
**not** the source dirs — it is the verified **dist** artifacts,
`dist/libs/report-schema` (framework-agnostic dual ESM+CJS, ADR 0015) and
`dist/libs/report-viewer` (APF with engine/renderer/schema inlined, ADR 0013),
built by the `pack` targets and published by `tools/publish-packages.mjs`
(ADR 0026).

## Commit messages — Conventional Commits

Every commit must follow [Conventional Commits](https://www.conventionalcommits.org):

```
<type>(<optional scope>): <subject>
```

`type` is one of `feat`, `fix`, `chore`, `docs`, `style`, `refactor`, `perf`,
`test`, `build`, `ci`, `revert`. Scope is free-form (e.g. `chore(tooling)`,
`docs(test)`). Config: [`commitlint.config.mjs`](../../commitlint.config.mjs).

- **Locally:** the husky `commit-msg` hook (`.husky/commit-msg`) runs commitlint
  on every commit; it is installed automatically by `prepare: husky` on
  `pnpm install`.
- **In CI:** `.github/workflows/release.yml` re-lints the whole PR commit range
  (local hooks can be skipped with `--no-verify`).

Check a message manually:

```bash
echo "feat(schema): add page-size model" | pnpm exec commitlint   # passes
echo "added page model"                   | pnpm exec commitlint   # rejected
```

## Adding a changeset (every PR that touches a published package)

```bash
pnpm changeset      # pick package(s) + bump (patch/minor/major), write a summary
```

Commit the generated `.changeset/*.md` file with your PR. Internal-only changes
(engine/renderer/ui-kit/apps) need no changeset.

## Cutting a release (E10-S7)

```bash
pnpm release:status     # preview pending bumps + CHANGELOG entries (non-destructive)
pnpm release:version    # consume changesets: bump versions + write/append CHANGELOG.md
pnpm release:dry-run    # readiness checks + pack gates + `npm publish --dry-run` of the dists
pnpm release:publish    # the real thing (normally run by CI on main, not by hand)
pnpm smoke:published    # clean-room install of the PUBLISHED packages from npmjs
```

### Step-by-step runbook (do these in order)

Publishing is **triggered by a push to `main`** — there is no "publish" command you
run by hand. You cut a release by getting a version-bump commit onto `main`; CI does
the rest. `release:publish` exists only for CI/emergency local use.

```bash
# 0. Pre-req (one-time): NPM_TOKEN secret is armed — see "Arming publishing" below.

# 1. Branch off main and consume the changesets into a version bump.
git checkout main && git pull
git checkout -b chore/release-vX.Y.Z
pnpm release:status          # preview the pending bumps + CHANGELOG (non-destructive)
pnpm release:version         # delete consumed changesets, bump versions, write CHANGELOGs
pnpm release:dry-run         # local proof: readiness + pack gates + `npm publish --dry-run`

# 2. Commit the release and open the PR (CI re-runs every gate).
git add -A
git commit -F <msgfile>      # e.g. "chore(release): vX.Y.Z" (use -F for multi-line bodies)
git push -u origin HEAD
# open the PR; wait for all gates green.

# 3. Land it on main. main must be a clean fast-forward / conflict-free merge
#    (see "Stacked story branches" — sync main first if it has diverged).
git push origin HEAD:main        # or merge the PR in the GitHub UI

# 4. CI publishes automatically. The `publish` job in release.yml runs ONLY on
#    push to main: re-runs every gate, then tools/publish-packages.mjs publishes the
#    dist artifacts (--access public, provenance), pushes tags
#    @rendara/report-schema@X.Y.Z + @rendara/report-viewer@X.Y.Z, and finishes with a
#    registry clean-room smoke of the just-published packages.

# 5. Verify.
npm view @rendara/report-viewer version   # → X.Y.Z
npm view @rendara/report-schema version   # → X.Y.Z
git fetch origin --tags                    # release tags present
```

**If the publish job fails** (bad token, registry hiccup) after the gates passed,
fix the cause and **re-run only the failed job** — the cached gates don't re-run:

- GitHub UI: **Actions → the Release run → "Re-run failed jobs"**.
- REST: `POST /repos/gambheera/rendara-reports/actions/runs/<run_id>/rerun-failed-jobs`.

The publish script is **idempotent**: versions already on the registry are skipped,
so re-running the workflow (or a merge with no version change) is a green no-op. It
refuses to publish if any changeset is unconsumed or a CHANGELOG's newest entry
doesn't match its package version. A green publish job with **nothing published**
means `NPM_TOKEN` was empty — the job guards every publish step behind
`have == 'true'`; check the "Detect NPM_TOKEN" step's `env: NPM_TOKEN:` (`***` =
present, blank = missing).

### Arming publishing (one-time / on token rotation)

Create the `@rendara` **organization** on npmjs.com, then add a publish-capable
token as the `NPM_TOKEN` repository secret. Until the secret exists, the publish
job skips itself and stays green.

**The token must be able to publish without an interactive OTP.** On accounts that
only offer **granular** access tokens (no classic "Automation" option), a granular
token gets the required **2FA-bypass** flag *only when it is created while account
2FA is enabled* — npm prompts for the OTP at creation, and that stamps the bypass.
So mint it in this order:

1. Account → **Two-Factor Authentication**: make sure 2FA is **ON**.
2. **Access Tokens → Generate New Token** (granular) → **Read and write** on
   Packages and scopes → scope it to the **`@rendara`** org (or all packages) →
   Generate (enter the OTP when prompted).
3. Put the value in the `NPM_TOKEN` secret (GitHub → repo **Settings → Secrets and
   variables → Actions**).

Symptoms of the wrong credential in the publish log: `E403 "may not perform that
action"` = token lacks scope access; `EOTP` = token isn't 2FA-bypass (2FA on);
`E403 "Two-factor authentication or granular access token with bypass 2fa enabled
is required"` = 2FA off with a non-bypass token. The fix for the latter two is a
granular token minted per the steps above (classic Automation tokens also work
where available).

(Publishing from a private repo? Set `RENDARA_NO_PROVENANCE=1` — npm provenance
requires a public repo.)

`@rendara/report-viewer` ships a **seeded** [`CHANGELOG.md`](../../libs/report-viewer/CHANGELOG.md)
(E9-S6): it is headed by the `# @rendara/report-viewer` line Changesets prepends
releases under, with a `## 0.0.0 — pre-release development` summary at the bottom;
`release:version` inserts generated version entries above it. The schema package's
[`CHANGELOG.md`](../../libs/report-schema/CHANGELOG.md) started at v1.0.0.

Consumer-facing docs: the [integration & upgrade guide](../guides/upgrading.md)
and the [schema versioning & migration policy](../schema-versioning.md).

## Release gates (must be green before publishing)

Beyond the DoD's per-PR CI, these package-level gates prove the tarballs are
publishable and consumable. They run in [`release.yml`](../../.github/workflows/release.yml)
and each must be green before cutting a release:

| Gate | Command | Proves |
| --- | --- | --- |
| **Clean-room install smoke test** ⭐ | `nx run report-viewer:clean-room` | The packed `@rendara/report-viewer` installs into a **fresh Angular app outside the monorepo**, AOT-builds, and **renders a report in a browser** — catching the runtime Linker ("JIT compiler unavailable") regression a build-only check misses (E9-S7, [ADR 0019](../adr/0019-viewer-clean-room-smoke-test.md)). |
| Viewer APF pack + tree-shake | `nx run report-viewer:pack` | The tarball is APF-compliant, self-contained (engine/renderer/schema bundled, no `@rendara/*` deps leak), advertises wide Angular peers, and has no eager side effects (E9-S1/S2). |
| Schema Node smoke | `nx run report-schema:pack` | `@rendara/report-schema` is framework-agnostic (no Angular) and validates a golden in plain Node via both ESM and CJS (E9-S3). |
| `viewer-demo` integration | `nx e2e viewer-demo-e2e` | The in-repo demo consumes the **built** package and renders/prints/exports with the public outputs wired (E9-S4). |
| Publish dry-run | `pnpm release:dry-run` | Release readiness (changesets consumed, CHANGELOG head = version, repo metadata) + both pack gates + `npm publish --dry-run` of the dists (E10-S7). |
| **Published clean-room** (post-publish) | `pnpm smoke:published` | The **published** packages, installed from npmjs, render a report in a fresh external app and validate a golden in Node — runs automatically after the real publish (E10-S7). |

The clean-room gates need registry access (a real `npm install` of Angular) and a
Playwright Chromium (`pnpm exec playwright install chromium`); run them locally with
`pnpm smoke:clean-room` (packed tarball) or `pnpm smoke:published` (npm registry).
