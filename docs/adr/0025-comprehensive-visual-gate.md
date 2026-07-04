# ADR 0025 — One comprehensive visual-regression gate: committed-baseline diff + determinism repeat + a completeness guard

- **Status:** Accepted
- **Date:** 2026-07-04
- **Story:** E10-S6 · Full visual-regression sweep

## Context

The pre-release story asks for "one comprehensive visual gate before release":
**all goldens across screen/print/zoom/RTL snapshotted and green, flaky tests
stabilized**, with the QA that the "suite [is] deterministic over repeated CI
runs".

The pieces already exist by E10-S5:

- The renderer goldens live on the **`visual` Nx target** in `apps/visual-e2e`,
  each snapshotted **on screen and under the print stylesheet**
  ([ADR 0010](0010-renderer-print-stylesheet.md)), across the **three engines**
  Blink/Gecko/WebKit ([ADR 0024](0024-cross-browser-visual-matrix.md)). Zoom is
  covered by the multi-page document golden's `transform: scale()`; RTL by the
  `rtl-table` golden ([ADR 0021](0021-i18n-and-rtl.md)).
- Baselines are **OS-rasterizer-specific**, so they are Linux-canonical and
  CI-generated ([ADR 0001](0001-visual-regression-determinism.md)). The
  determinism knobs (fixed viewport/scale/scheme, disabled animations, embedded
  font, `retries: 0`) are already in the config.
- `cross-browser.yml` (E10-S5) **seeds** the `-linux.png` set on every run and
  uploads it for a maintainer to commit, but it only self-checks freshly-rendered
  output — it is **not** a regression gate over committed baselines. Its own
  header defers that gate to this story. **No baselines are committed yet.**

So the gap is not new goldens — it is the **gate**: a single job that diffs those
goldens against the *committed* canonical baselines, proves the sweep is stable
over repeats, and cannot silently lose coverage. Two forces shape the design:

- A `playwright test` run only checks the goldens it finds a committed baseline
  for. A spec added without a committed baseline would **silently fall out** of
  the gate — a false green that defeats "comprehensive".
- Canonical baselines can only be produced on Linux/CI, and none are committed on
  day one, so a strict gate would be red until a maintainer seeds it. The other
  CI gates in this repo are self-contained and green; a knowingly-red new gate
  would erode the signal.

## Decision

1. **A dedicated gate workflow, `.github/workflows/visual.yml`**, separate from
   but complementary to `cross-browser.yml`: cross-browser **seeds** the
   baselines, visual **gates** over the committed ones. In `strict` mode it runs
   the completeness guard, then `nx run visual-e2e:visual` (the diff against
   committed baselines), then the determinism pass — all with `--skip-nx-cache`
   so a cached run can't mask a regression.

2. **Determinism via a `--repeat-each=3` configuration** (`visual:determinism` on
   the `visual` target). Re-rendering every golden three times per engine against
   the same committed baseline, with `retries: 0` kept, is the practical proxy for
   "deterministic over repeated CI runs": a flake fails the build instead of being
   retried away.

3. **A completeness guard, `tools/check-visual-baselines.mjs`**, that derives the
   expected baseline set from the specs (`toHaveScreenshot('…')`) × the engines
   (the config's `projects[].name`) and diffs it against what is committed,
   failing on **missing** *or* **orphan** baselines. Nothing is hard-coded, so it
   self-updates as goldens/engines change. This is what makes "comprehensive"
   enforceable rather than aspirational.

4. **A self-arming bootstrap** driven by the guard's `--mode=detect`:
   `bootstrap` (nothing committed → gate green, armed but idle), `strict` (full
   set committed → run the diff + determinism), or a hard failure on a *partial*
   set. The gate stays green through the documented seeding bootstrap and
   auto-activates the moment the canonical `-linux.png` set is committed — no
   knowingly-red check, no auto-seeding that would bypass "no unreviewed pixel
   diffs" (brief §9).

## Consequences

- **+** One authoritative gate over the full screen/print/zoom/RTL × 3-engine
  matrix; a regression in any golden, on any engine, fails one required check.
- **+** The completeness guard closes the false-green hole — a golden cannot drop
  out of the gate, and a stale orphan baseline is surfaced.
- **+** The determinism repeat locks in the existing stability knobs and makes any
  future flake fail loudly rather than silently retrying.
- **+** Green through the bootstrap, strict thereafter, with no manual workflow
  edit — the transition is a baseline commit, reviewed like any other.
- **−** The gate re-renders the matrix (and 3× for determinism), overlapping
  `cross-browser.yml`'s render cost on each PR. Accepted: the two jobs answer
  different questions (fresh-render fidelity vs. committed-baseline regression),
  and the fixtures are fast and server-less.
- **−** The guard parses spec/config text with regexes; a wildly different
  `toHaveScreenshot`/`name:` spelling would slip past it. Mitigated by matching the
  house style the specs already use, and by the diff run itself failing on a truly
  missing baseline.

## Alternatives considered

- **Fold seeding into this gate (seed-then-self-check).** Rejected: that is what
  `cross-browser.yml` already does, and self-checking freshly-rendered output is
  not a regression gate — it never diffs against a reviewed baseline.
- **Strict gate, red until seeded.** Rejected: it leaves a knowingly-red required
  check on the PR and every PR until a maintainer seeds, eroding the green-means-
  good signal. The self-arming detect gives the same end state without the red.
- **Auto-commit seeded baselines from CI.** Rejected: it would bypass human review
  of rendered-output changes (brief §9 "no unreviewed pixel diffs").
- **No completeness guard; trust Playwright's missing-snapshot behaviour.**
  Rejected: it couples the whole "comprehensive" guarantee to a runner default and
  gives no orphan detection; an explicit, self-updating contract is cheap and
  auditable.
- **New dedicated zoom fixture.** Rejected as unnecessary: the multi-page document
  golden already exercises `transform: scale()` zoom on screen and print, so zoom
  is covered without new baselines to seed.
