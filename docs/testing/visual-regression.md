# Visual-regression harness (E0-S5)

Pixel-diff snapshots catch unintended changes to rendered output (brief §9: "no
unreviewed pixel diffs"). This is the **harness**; the renderer it ultimately
guards lands in Epic 4.

## Why a "stable rendering environment" is the whole game

A screenshot baseline is **OS-rasterizer-specific** — the *same* font renders
differently on Windows (DirectWrite) and Linux (FreeType). Embedding a font
removes font-*availability* variance but **not** rasterizer variance. So
baselines are only portable if the OS is fixed too.

**Decision:** canonical baselines are **Linux only**, generated in CI (the same
Linux Playwright environment that checks them). See
[ADR 0001](../adr/0001-visual-regression-determinism.md). Determinism knobs, in
[`apps/visual-e2e/playwright.visual.config.mts`](../../apps/visual-e2e/playwright.visual.config.mts):

- fixed `1280×720` viewport + `deviceScaleFactor: 1`
- `colorScheme: 'light'`, `toHaveScreenshot({ animations: 'disabled', caret: 'hide' })`
- small tolerances (`maxDiffPixelRatio: 0.01`, `threshold: 0.2`) to absorb sub-pixel noise
- the example spec renders a **self-contained fixture** via `page.setContent()`
  with an **embedded woff2 font** and `await document.fonts.ready` — no app, no
  web server, nothing environment-dependent except the OS rasterizer.

## A separate `visual` target (not `e2e`)

Visual regression runs under its own **`visual`** target, kept out of the
functional `e2e` gate so the two never block each other. The config is named
`playwright.visual.config.mts` (not `playwright.config.mts`) specifically so the
`@nx/playwright/plugin` does **not** infer an `e2e` target for the project.

```bash
pnpm visual          # check current output against committed baselines
pnpm visual:update   # regenerate baselines (nx run visual-e2e:visual:update)
```

Since **E10-S5** the `visual` target runs a **cross-browser matrix** — the three
rendering engines Blink (`chromium`, i.e. Chrome + Edge), Gecko (`firefox`) and
WebKit (`webkit`, Safari), each snapshotting every golden on screen **and** under
the print stylesheet. Each engine gets its own baseline; run one engine with
`nx run visual-e2e:visual:<chromium|firefox|webkit>`. See
[cross-browser.md](cross-browser.md) for the engine mapping and the documented
known differences.

## Baseline storage strategy

- Baselines live next to the spec under
  `apps/visual-e2e/e2e/__screenshots__/<spec>/<name>-<project>-<platform>.png`,
  where `<project>` is the engine (`chromium` / `firefox` / `webkit`) — one
  baseline per engine (E10-S5).
- **Only `*-linux.png` is committed** (canonical). `*-win32.png` / `*-darwin.png`
  are **git-ignored** — they are throwaway baselines for local iteration and must
  never be committed (they would not match CI).
- PNGs are marked `binary` in `.gitattributes`.

## Bootstrapping (why no baselines are committed yet)

This story ships the harness but **no committed baselines** — none exist for
Linux yet, because there is no Linux environment here (local is Windows) and
**CI is E0-S3**. The bootstrap, once CI exists:

1. CI runs `pnpm visual` on Linux; with no baseline it **fails** and uploads the
   `*-actual.png` it captured.
2. A maintainer runs `pnpm visual:update` in the same Linux environment (CI
   artifact, the CI "update" job, or a Playwright container) and commits the
   resulting `*-linux.png`.
3. Subsequent runs diff against that committed baseline.

Until then the `visual` target is **armed but unseeded** and is deliberately
**not** part of the default green gate. Locally you can still exercise the full
pipeline: `pnpm visual:update` writes a `-win32.png` (git-ignored), `pnpm visual`
then passes, and any change to the fixture produces a failing diff with
`*-actual.png` / `*-diff.png` under the git-ignored `dist/.playwright/…` output.
(Verified during E0-S5: a one-colour fixture change failed the check and emitted
a reviewable diff image.)

Since **E10-S5**, the `Cross-browser` workflow
([`.github/workflows/cross-browser.yml`](../../.github/workflows/cross-browser.yml))
performs step 2 for the whole engine matrix on Linux: it seeds
(`visual:update`), self-checks (`visual`), and uploads the generated `-linux.png`
set + report as the `cross-browser-visual` artifact for a maintainer to commit.
The comprehensive regression gate over those committed baselines is the **E10-S6**
`Visual regression` workflow — see [The comprehensive gate](#the-comprehensive-gate-e10-s6).

**E4-S8** defines the **complete render baseline set** (the screen + print matrix
above) but, on a Windows dev machine, still cannot produce the canonical
`*-linux.png`. The specs/stylesheet/fixtures are verified green locally on
`-win32`; the protected Linux baselines are seeded by the CI "update" job per the
bootstrap above, after which every golden's screen and print snapshot diffs
against a committed baseline and **changes require review** (brief §9: "no
unreviewed pixel diffs").

## The render baseline (E4-S8)

E4-S8 is the Epic-4 capstone that turns the per-story renderer specs into one
**complete, protected baseline**: every golden snapshotted **on screen *and*
under the print stylesheet**. The set:

| Spec (`apps/visual-e2e/e2e/…`)        | Golden                              | Screen | Print |
| ------------------------------------- | ----------------------------------- | :----: | :---: |
| `certificate-page.visual.spec.ts`     | Certificate (text + shapes + image) |   ✓    |   ✓   |
| `element-types.visual.spec.ts`        | One of each element type            |   ✓    |   ✓   |
| `plain-table.visual.spec.ts`          | Ungrouped data table                |   ✓    |   ✓   |
| `grouped-table.visual.spec.ts`        | Grouped data table                  |   ✓    |   ✓   |
| `multi-page-document.visual.spec.ts`  | Multi-page document at reduced zoom |   ✓    |   ✓   |
| `watermark-page.visual.spec.ts`       | Watermarked page (E4-S7)            |   ✓    |   ✓   |

(`harness.visual.spec.ts` is the E0-S5 smoke fixture, and
`style-isolation.visual.spec.ts` is a Shadow-DOM isolation e2e — neither is a
golden render, so they are not part of this screen+print matrix.)

### Print snapshots and the print stylesheet

The print snapshots run the same fixture under
`page.emulateMedia({ media: 'print' })`. The print rules are the renderer's
**genuine** `@media print` stylesheet (`RENDERER_PRINT_CSS`, see
[ADR 0010](../adr/0010-renderer-print-stylesheet.md)): the page drop-shadow and
the dashed printable-area guide vanish, the grey backdrop goes white, inter-page
gaps collapse, `@page { margin: 0 }` hands the physical page to the browser, and
`print-color-adjust: exact` keeps fills/table-bands/the watermark from being
dropped. e2e projects can't import workspace libs (Nx boundaries), so the
stylesheet is emitted to `__fixtures__/renderer-print.css` by
`pnpm render-fixtures:generate` (drift-guarded by `golden-page-html.spec.ts`) and
applied by the shared `e2e/fixture-page.ts` helper.

### Shared fixture scaffold

`e2e/fixture-page.ts` is the single home for the fixture document (embedded font
+ on-screen chrome + the print stylesheet). A golden spec supplies only its
serialized HTML and a test id via `fixtureDocument(html, testId)`, then asserts a
screen and a print `toHaveScreenshot`.

## The comprehensive gate (E10-S6)

E10-S6 is the pre-release capstone: **one** gate that diffs every golden — across
**screen / print / zoom / RTL**, on all three engines — against the *committed*
canonical baselines, and proves the sweep is stable over repeats. It sits on top
of, and is complementary to, the E10-S5 seed job: `cross-browser.yml` **produces**
the baselines, [`visual.yml`](../../.github/workflows/visual.yml) **gates** over
them. Rationale in [ADR 0025](../adr/0025-comprehensive-visual-gate.md).

### The complete golden set

Every `*.visual.spec.ts` under `apps/visual-e2e/e2e`, and the render dimension it
covers. Each snapshot has **one baseline per engine** (`chromium` / `firefox` /
`webkit`), so the committed set is **16 snapshots × 3 engines = 48** `-linux.png`.

| Spec                                 | Golden                              | Screen | Print | Dimension exercised    |
| ------------------------------------ | ----------------------------------- | :----: | :---: | ---------------------- |
| `certificate-page.visual.spec.ts`    | Certificate (text + shapes + image) |   ✓    |   ✓   | screen + print         |
| `element-types.visual.spec.ts`       | One of each element type            |   ✓    |   ✓   | screen + print         |
| `plain-table.visual.spec.ts`         | Ungrouped data table                |   ✓    |   ✓   | screen + print         |
| `grouped-table.visual.spec.ts`       | Grouped data table                  |   ✓    |   ✓   | screen + print         |
| `multi-page-document.visual.spec.ts` | Multi-page document, `scale()`      |   ✓    |   ✓   | **zoom** + screen/print |
| `watermark-page.visual.spec.ts`      | Watermarked page                    |   ✓    |   ✓   | screen + print         |
| `rtl-table.visual.spec.ts`           | Right-to-left mirrored table        |   ✓    |   ✓   | **RTL** + screen/print  |
| `search-highlight-page.visual.spec.ts` | In-report search highlight        |   ✓    |   —   | screen                 |
| `harness.visual.spec.ts`             | E0-S5 determinism smoke fixture     |   ✓    |   —   | screen                 |

(`style-isolation.visual.spec.ts` is assertion-based — computed styles inside a
Shadow root — so it takes no screenshot and has no baseline; the completeness
guard derives that automatically from its lack of `toHaveScreenshot` calls.)

### Determinism over repeated runs

The gate runs the whole matrix, then re-runs it under the `determinism`
configuration (`--repeat-each=3` — every golden rendered three times per engine
against the same baseline). With `retries: 0` kept in the config a flake **fails**
the build instead of being retried away — the QA's "deterministic over repeated CI
runs". An audit for E10-S6 found no nondeterminism to fix; the repeat pass is what
locks that in.

```bash
pnpm visual:determinism        # nx run visual-e2e:visual:determinism (--repeat-each=3)
```

### The completeness guard

A `playwright test` run only checks the goldens it finds a committed baseline for,
so a spec added without a baseline would silently fall out of the gate.
[`tools/check-visual-baselines.mjs`](../../tools/check-visual-baselines.mjs) closes
that hole: it derives the expected set from the specs (`toHaveScreenshot('…')`) ×
the engines (the config's `projects[].name`) and diffs it against what is
committed, failing on **missing** *or* **orphan** baselines. Nothing is
hard-coded, so it self-updates as goldens/engines change.

```bash
pnpm visual:verify-baselines                       # assert the -linux set is exactly complete
VISUAL_BASELINE_PLATFORM=win32 pnpm visual:verify-baselines   # dry-run against a local throwaway set
```

### Self-arming bootstrap

Canonical baselines are Linux-only and none are committed on day one, so the gate
classifies the committed set (`--mode=detect`) and adapts:

- **bootstrap** — nothing committed yet: the gate is *armed but unseeded* and stays
  **green** (there is nothing to regress against). Download the `cross-browser-visual`
  artifact from the E10-S5 job and commit its `-linux.png` set to activate it.
- **strict** — the full set is committed: run the completeness guard, the diff
  (`pnpm visual`), and the determinism pass. A real diff or flake fails the build.
- a **partial** set (some committed, some missing, or an orphan) fails the gate
  outright — a human error to fix, not a state to gate through.

The gate therefore stays green through the seeding bootstrap and activates the
moment the baselines are committed — no knowingly-red check, and no auto-seeding
that would bypass review ("no unreviewed pixel diffs", brief §9).

## Adding a visual test in later stories

1. Add `*.visual.spec.ts` under `apps/visual-e2e/e2e/` (render via
   `page.setContent()` or, once the renderer exists, mount it), embed/await fonts,
   and assert `toHaveScreenshot('<name>.png')`.
2. Generate the Linux baseline in CI / a Linux container and commit the
   `*-linux.png`.
3. When a change to rendered output is **intentional**, run `pnpm visual:update`
   in the canonical environment and commit the new baselines **with an
   explanation** — never blind-overwrite (brief Epic-0 guidance).
