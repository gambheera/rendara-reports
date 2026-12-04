---
name: story
description: >-
  Implements a single Rendara Reports story plan-first with full Definition of Done
  verification and stops for review. Use when the user invokes /story, names a story ID
  (e.g., E5-S4, post-v1 story), or asks to implement a story from RENDARA_BACKLOG.md.
---

# Rendara Single-Story Workflow

Apply this workflow strictly to the **one** story the user asked to implement. Never fold in a second story or start the next story without explicit approval.

## Phase 1: Scoped Discovery & Plan (No Code Yet)

1. **Read only the target story** in `docs/claude_prompts/RENDARA_BACKLOG.md` (do not read the entire backlog):
   - Extract its user story, acceptance criteria, story-specific QA, and `🖼 UI ref` (if present).
   - If the story involves UI, inspect the referenced mockup (`screen.png` and `code.html` layout hint) under `docs/ui-mockups/stitch_rendara_design_system/<screen-folder>/` and apply the reconciliation rules in `docs/claude_prompts/RENDARA_PROJECT_BRIEF.md` §12.3 and tokens in `docs/ui-mockups/stitch_rendara_design_system/design.md`.
   - Inspect only the relevant existing source files and ADRs (`docs/adr/README.md`) needed to plan accurately.
2. **Restate to the user:**
   - Story ID & scope
   - Acceptance criteria & story-specific QA
   - Global Definition of Done (`docs/claude_prompts/RENDARA_PROJECT_BRIEF.md` §9 / `CONTRIBUTING.md`) items applicable to this story (marking genuine `N/A` items with a one-line reason)
   - Contract/governance check: whether the story touches `@rendara/report-schema` (requires explicit schema sign-off + migration), requires a Changeset (`@rendara/report-schema` or `@rendara/report-viewer`), or warrants a new ADR (`docs/adr/NNNN-*.md`)
3. **Present a concrete implementation plan:**
   - Exact files to create or modify (verifying Nx module-boundary legality)
   - Unit, component, e2e, a11y (axe), and visual-regression tests to add or update
4. **STOP.** Wait for the user's explicit approval before creating or editing any code files.

## Phase 2: Implementation & Quality Gates (After Approval)

1. **Branching:** Ensure work is on a dedicated story branch (`feat/<story-id>-<slug>`, `fix/...`, `docs/...`, or `chore/...`).
2. **Implement only the approved story**, strictly respecting `AGENTS.md` hard rules (no `eval`/`new Function`, viewer style isolation, Nx module boundaries, Angular 21 standalone/signals/zoneless, `rdr` prefixes).
3. **Write required tests** (coverage bars: engine/schema ≥ 90%, UI ≥ 80%) and update docs/Storybook/`viewer-demo`/ADR/Changeset as applicable.
4. **Run verification gates** and fix any issues without weakening or skipping tests:
   - `pnpm lint:affected` (or `pnpm lint`)
   - `pnpm test:affected` (or targeted `npx nx test <project>`)
   - `npx nx affected -t build` (and `pack` / `perf:bench` if viewer, schema, or performance paths changed)
   - Relevant Playwright e2e / axe / visual specs if UI or rendering changed
   - `pnpm format:check` (`pnpm format` if needed)
5. **Prepare single-story PR:** Commit using Conventional Commits, open/prepare the PR using `.github/PULL_REQUEST_TEMPLATE.md` with the DoD checklist completed and QA evidence recorded, then **STOP and wait for user review**.
