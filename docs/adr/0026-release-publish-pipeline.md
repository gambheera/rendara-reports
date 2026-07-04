# ADR 0026 — v1.0.0 publish pipeline: npm publish of the verified dists + release tags, not `changeset publish`

- **Status:** Accepted
- **Date:** 2026-07-04
- **Story:** E10-S7 · Release v1.0.0

## Context

E10-S7 must actually publish `@rendara/report-schema` and
`@rendara/report-viewer` (QA: "publish dry-run → real publish; clean-room
install of the **published** packages renders a report"). The repo already had
every piece *except* the publish itself:

- **Versioning** is Changesets (E0-S7): `changeset version` bumps versions and
  writes CHANGELOGs. That part is kept unchanged — this release consumed all
  11 pending changesets plus a `major` release changeset, taking both packages
  `0.0.0 → 1.0.0`.
- **The publishable artifacts are not the source dirs.** The viewer publishes
  the APF dist with engine/renderer/schema inlined (`nx run report-viewer:pack`,
  [ADR 0013](0013-viewer-apf-packaging.md)); the schema publishes a
  framework-agnostic dual ESM+CJS dist ([ADR 0015](0015-schema-framework-agnostic-packaging.md)).
  The source `package.json`s carry `workspace:*` deps and no build output.
- **The gates exist**: pack verification, tree-shake + budget checks, the
  viewer-demo integration e2e, and the tarball clean-room smoke
  ([ADR 0019](0019-viewer-clean-room-smoke-test.md)) all run in `release.yml`.

The stock Changesets ending — `changeset publish` — publishes **from the
workspace package directories**, which here would ship broken packages. And the
E0-S7 dry-run (`pnpm -r publish --dry-run` over the source dirs) proved the
wrong thing for the same reason.

## Decision

A single release script, **`tools/publish-packages.mjs`**, owns the publish;
Changesets keeps owning versioning/CHANGELOGs. The script:

1. **Refuses unready releases:** unconsumed changesets, a CHANGELOG whose
   newest `## x.y.z` doesn't match `package.json`, missing `repository`
   metadata (provenance needs it), or a `private` flag.
2. **Builds through the pack gates** (`nx run <lib>:pack`) and asserts the
   dist `package.json` version equals the source lib's (stale-build guard —
   also enforced per-PR in `verify-*-pack.mjs`).
3. **Publishes the dists** with `npm publish <dist> --access public`,
   `--provenance` on GitHub Actions (OIDC; `RENDARA_NO_PROVENANCE=1` opt-out
   for private-repo publishing). Versions already on the registry are
   **skipped**, so re-runs and no-change merges are green no-ops.
4. **Tags** what it published (`@rendara/report-schema@x.y.z`, …) — the same
   tag shape `changeset tag` would create, but only for actually-published
   packages (Changesets would also tag the private engine/renderer, which it
   versions as internal deps but which never ship).

`--dry-run` runs the same checks + gates and passes `--dry-run` to
`npm publish`; it replaces the old placeholder as `pnpm release:dry-run`, so
**every PR** exercises the identical path the real publish takes.

The `publish` job in `release.yml` runs on **push to `main` only**, `needs:`
all six existing gates, authenticates via the `NPM_TOKEN` secret (job
self-skips while the secret is absent, so the pipeline is green before the
scope exists), pushes the tags, and then runs the **registry clean-room**
(`pnpm smoke:published`): `tools/clean-room-smoke.mjs --from-registry` installs
the *just-published* viewer from npmjs into the fixture app (bounded wait for
registry propagation), AOT-builds, renders in headless Chromium, and validates
a golden through the published schema in plain Node — the story's QA bar,
verified against the registry rather than a local tarball.

## Consequences

- The release PR is the whole ceremony: `changeset version` output + review.
  Merge = publish. No manual `npm publish` from a laptop, no half-released
  states (gates re-run on main before anything ships).
- Idempotent publishing means the workflow can re-run safely after transient
  failures (e.g. tag push races, registry flakes) without version arithmetic.
- The dry-run PR gate now builds both dists, adding ~a viewer build to the
  `publish-dry-run` job — accepted; it is the only gate that proves readiness
  *before* merge.
- `changeset tag` is unused; if a future tool expects its exact tag semantics,
  the script's tags are compatible for the published packages.
- Rollback policy stays npm-native: a bad release is followed by a fixed
  patch (`npm deprecate` for the bad version); `npm unpublish` is not part of
  the pipeline.
