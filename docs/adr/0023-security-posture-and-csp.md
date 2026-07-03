# ADR 0023 — Security posture: output escaping, image-URL allow-listing, a no-`eval` gate, CSP guidance, and a production audit gate

- **Status:** Accepted
- **Date:** 2026-07-03
- **Story:** E10-S4 · Security review

## Context

The embeddable viewer renders **untrusted Data JSON** — and often a **template
authored by a less-trusted user** — inside a host application's origin (brief §6,
§7, §9). The security review had to (a) confirm the runtime neutralises XSS from
both data and template, (b) confirm image/URL allow-listing, (c) confirm no
`eval` / `new Function`, (d) document CSP guidance, and (e) make dependency review
clean, all with tests and a CI gate (the story's acceptance + QA).

The review found the runtime controls already in place from earlier epics:
interpolation-only text in the Angular components (no `[innerHTML]`), an escaping
headless serializer (`escapeText` / `escapeAttr`), `sanitizeImageUrl` on every
image source, the JSONata sandbox (no `eval`), and style isolation (ADR 0009). The
gaps were **proof, documentation, and enforcement**, not missing runtime code — so
this story adds **no production-code change**; it locks the existing guarantees in
with tests, docs, and a gate.

## Decision

### 1. Prove XSS neutralisation with an end-to-end fixture suite

`libs/report-viewer/src/lib/report-viewer/security-xss.spec.ts` drives the **real**
pipeline (`runPipeline` → `buildDocumentViewModel` → the headless
`serializeDocumentToHtml`, plus a live `ReportRenderer` component render) with
attack payloads planted in **data** (customer name, address, table cells, a bound
image URL) and in **template** (static text, a table header, a static image `src`,
the watermark caption). Rather than substring-grepping the escaped HTML (the
escaped payload still *contains* `onerror=`), each output is re-parsed into a DOM
and checked **structurally**: no `<script>`/`<iframe>` element, no inline `on*`
handler attribute, no dangerous-scheme URL — while the payload survives verbatim as
`textContent`, proving it was treated as data.

### 2. Enforce "no `eval` / `new Function`" with a source-scan gate

`security-no-eval.spec.ts` reads every first-party `.ts` source file (all `src`
trees under `libs` and `apps`, excluding specs/stories/generated) and fails on any
`eval(`, `new Function(`, or `Function(` **call site**. Files are stripped of
comments and string/template contents first, so the many doc-comments that mention
`` `eval` ``/`` `new Function` `` in prose don't false-positive; stripping can only
ever cause a false *positive* (a failed build a developer resolves), never a false
negative. This turns a prose promise into a regression-proof test.

### 3. Document the security model + CSP guidance

A repo-root `SECURITY.md` records the threat model, the four guarantees (no code
execution, output escaping, image-URL allow-listing, style isolation), **CSP
guidance** for host apps, the audit policy, and private vulnerability reporting.
The viewer `README.md` gets a concise *Security & Content-Security-Policy* section
linking to it. The headline CSP facts: the viewer needs **no `'unsafe-eval'`**
(sandboxed JSONata); it needs `style-src` to allow the report's **inline style
attributes** (absolute positioning) and Angular's component `<style>` elements
(`'unsafe-inline'` or an `ngCspNonce`); and `img-src` should list the host's image
origins (the viewer only emits allow-listed `http(s)`/`data:image` URLs).

### 4. A production-scoped dependency-audit gate with a documented triage

`.github/workflows/security.yml` runs `pnpm audit --prod` on push/PR. The gate is
scoped to the **production** graph — what a consumer installs — because dev/build
tooling advisories (bundlers, dev servers, test runners) never ship to host apps.
The only production-graph advisories are Angular framework packages reached through
`@angular/cdk`; because `@rendara/report-viewer` declares Angular as a **peer**
(`>=20`), those are host-controlled and remediated by the consumer's own Angular
version. They are triaged in `package.json` `pnpm.auditConfig.ignoreGhsas` with a
rationale mirrored in `SECURITY.md`, so the gate is **green today** and turns red on
any *new* production advisory in first-party or newly-added runtime deps.

## Consequences

- **+** XSS from data and template is now a tested, enforced property, not an
  assumption; the no-`eval` rule is machine-checked on every run.
- **+** Host developers get concrete, copy-pasteable CSP guidance and a clear
  security contract; the viewer works under a strict `script-src` with no
  `'unsafe-eval'`.
- **+** A CI audit gate prevents a vulnerable **runtime** dependency from landing
  unreviewed.
- **−** The `--prod` audit gate deliberately ignores dev-tooling advisories, so
  those are handled by routine maintenance, not this gate. This is the honest
  scope for a "host-app developer trust" gate but means the gate is not a
  whole-workspace audit.
- **−** The Angular-framework advisories are *triaged*, not fixed here: clearing
  them needs a workspace Angular patch bump (≥ 21.2.17), which is a separate
  maintenance change (lockfile churn, full retest) kept out of this security PR.
- **−** A strict CSP still needs `style-src` to permit inline style attributes,
  because the report positions elements inline; a nonce-able-stylesheet renderer
  is a possible future enhancement.

## Alternatives considered

- **Patch-bump Angular across the monorepo now** to clear the audited advisories
  at their source — rejected for this story: it is a dependency-maintenance change
  with broad lockfile churn and a full retest, and the framework advisories track
  upstream Angular releases regardless; folding it into a security-*review* PR
  would enlarge and destabilise the diff.
- **Gate on the full `pnpm audit` (incl. dev deps)** — would fail the build on
  bundler/dev-server/test-runner CVEs that never reach a host app, coupling every
  feature PR to upstream tooling-patch lag. `--prod` targets the surface the story
  is about ("*a host-app developer, I trust the viewer with my data*").
- **A DOM sanitizer library (DOMPurify) on rendered output** — unnecessary and
  wrong-shaped: the renderer never emits template/data strings *as markup* in the
  first place (interpolation + serializer escaping), so there is no HTML to purify;
  adding a sanitizer would imply an HTML sink the design deliberately avoids.
- **Runtime-config allow-list for image hosts** — considered for `img-src`-style
  control inside the viewer; deferred as host-app CSP already governs image
  origins, and the scheme allow-list already blocks the dangerous cases.
