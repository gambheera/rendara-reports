# Rendara Reports — Antigravity Workspace Rules

**Rendara Reports** is a **100% front-end Angular 21** reporting platform in an **Nx + pnpm** monorepo with two parts sharing one codebase:

- **Report Designer** (`apps/designer`) — a four-zone web authoring portal for designing reports on a canvas and exporting a versioned **Template JSON**.
- **Report Viewer** (`libs/report-viewer`, published to npm as `@rendara/report-viewer`) — an embeddable standalone Angular component that renders **Template JSON + Data JSON** inside any Angular (`>=20`) host application.

## Authoritative References

- **Architecture map & boundaries:** `ARCHITECTURE.md` and `docs/architecture/module-boundaries.md`
- **Contributor workflow & PR gates:** `CONTRIBUTING.md` and `.github/PULL_REQUEST_TEMPLATE.md`
- **Full product vision, schema/binding/rendering specs, DoD (§9), and UI reconciliation (§12.3):** `docs/claude_prompts/RENDARA_PROJECT_BRIEF.md`
- **Architecture Decision Records (`0000`–`0026`, append-only):** `docs/adr/README.md`
- **Story backlog (large — read ONLY the specific story requested, never dump the whole file):** `docs/claude_prompts/RENDARA_BACKLOG.md`
- **UI mockups:** `docs/ui-mockups/stitch_rendara_design_system/<screen-folder>/{screen.png,code.html}` (note the `stitch_rendara_design_system/` prefix on paths listed in brief §12.1)
- **Design tokens:** `docs/ui-mockups/stitch_rendara_design_system/design.md` and `docs/design-system/tokens.md`
- **Release runbook:** `docs/tooling/releases.md`

## Repository Status

Epics **E0 through E10 (`v1.0.0`)** are implemented, verified, and tagged (`@rendara/report-schema@1.0.0`, `@rendara/report-viewer@1.0.0`). Ongoing work covers maintenance, bug fixes, release operations, documentation, and post-v1 enhancements.

## Commands (Windows + PowerShell, `pnpm` + `nx`)

- **Install:** `pnpm install`
- **Project graph:** `pnpm graph` (`npx nx graph`)
- **Lint (incl. Nx module boundaries):** `pnpm lint` · `pnpm lint:affected`
- **Unit & component tests (Vitest):** `pnpm test` · `pnpm test:affected` · `npx nx test <project>` · `npx nx test <project> -- <file>` · `npx nx test <project> -- -t "test name"`
- **E2E + axe a11y (Playwright):** `pnpm e2e` · `npx nx e2e designer-e2e` · `npx nx e2e viewer-demo-e2e`
- **Visual regression:** `pnpm visual` (Linux baselines are canonical in CI; follow `docs/testing/visual-regression.md` before updating snapshots)
- **Performance & package gates:** `pnpm perf:bench` · `npx nx run report-viewer:pack` · `npx nx run report-schema:pack` · `pnpm smoke:clean-room`
- **Storybook & API docs:** `npx nx storybook <lib>` · `pnpm storybook:build` · `pnpm docs:build`
- **Formatting & workspace smoke:** `pnpm format` · `pnpm format:check` · `pnpm smoke`
- **Changesets & releases:** `pnpm changeset` · `pnpm release:status` · `pnpm release:dry-run`

Coverage thresholds enforced in CI: **engine/schema ≥ 90%**, **UI ≥ 80%**.

## How We Work

- **One story or scoped task at a time.** Never start the next story without explicit user go-ahead.
- **Plan first and wait for explicit approval** before writing or editing production/test code. When implementing a backlog story, activate the workspace `story` skill (`.agents/skills/story/SKILL.md`).
- **Meet the Definition of Done (`RENDARA_PROJECT_BRIEF.md` §9 / `CONTRIBUTING.md`)** plus any story-specific QA on every change.
- **Conventional Commits required** (`feat(scope): ...`, `fix(scope): ...`, `docs: ...`, `chore: ...`), enforced locally by husky + commitlint and in CI.
- **Changesets:** Add a changeset (`pnpm changeset`) on any PR that modifies `@rendara/report-schema` or `@rendara/report-viewer`. Internal/designer/docs-only changes need no changeset.
- **ADRs:** Record any significant architectural decision as a new append-only ADR (`docs/adr/NNNN-kebab-title.md` from `docs/adr/template.md`) and index it in `docs/adr/README.md`.
- **Single-story PRs:** Keep branches (`feat/<id>-<slug>`, `fix/...`, `docs/...`, `chore/...`) and PRs small, fill in `.github/PULL_REQUEST_TEMPLATE.md`, and **stop for review** before merging.

## Hard Rules (Never Violate)

1. **Never introduce `eval` or `new Function`.** Template expressions execute **only** through the sandboxed JSONata engine in `libs/report-engine`.
2. **Viewer style isolation & light footprint.** `@rendara/report-viewer` must never leak styles into (or inherit breaking styles from) host apps and must not depend on a heavy UI kit — Angular CDK + scoped CSS + `--rdr-*` custom properties + opt-in Shadow DOM only.
3. **Strict Nx module boundaries:**
   - `report-schema` ← `report-engine` ← `report-renderer` ← `report-viewer`
   - `ui-kit` is self-contained (designer-only, unpublished)
   - `apps/designer` depends inward on `report-schema`, `report-engine`, `report-renderer`, `ui-kit`
   - `apps/viewer-demo` depends **only** on `@rendara/report-viewer` (built package)
4. **Never weaken, skip, or delete a test** to make CI pass, and never blindly overwrite visual-regression baselines without explanation.
5. **Template JSON schema is a versioned contract.** Any change to `@rendara/report-schema` requires a `schemaVersion` bump, a migration in `libs/report-schema/src/lib/migrate.ts`, and **explicit user sign-off before coding** (always ask first).
6. **Angular 21 conventions:** Standalone components, signals (`@ngrx/signals` in `apps/designer`, plain signals/inputs in `report-renderer` and `report-viewer`), `@if`/`@for` control flow, zoneless change detection (no `NgModule`, no `Zone.js`), strict TypeScript, and `rdr` selector prefixes (`rdr-kebab-case` elements, `rdrCamelCase` attributes).
7. **UI fidelity & reconciliation (`RENDARA_PROJECT_BRIEF.md` §12.3):** Canonical product name is "Rendara Reports" (wordmark "Rendara"); clean designer top bar; left tabs `Insert / Layers / Data`; v1 palette (`Text`, `Image`, `Line`, `Rectangle`, `Ellipse`, `Data Table` unless explicitly building a post-v1 item); **mm** authoring units; accent `#4F46E5`; fixed `Invoice — Acme Corp` sample data. Treat Stitch `code.html` as a layout hint only — re-implement cleanly in Angular.
