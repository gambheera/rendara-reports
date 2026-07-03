# Security policy

Rendara Reports renders **untrusted Data JSON** — and often a **template authored
by a less-trusted user** — inside a host application's page. The embeddable
`@rendara/report-viewer` therefore treats every string in the data and the
template as hostile input. This document is the product's security model, the
Content-Security-Policy guidance for host apps, the dependency-audit policy, and
how to report a vulnerability.

It is the canonical companion to the per-package note in
[`libs/report-viewer/README.md`](libs/report-viewer/README.md#security--content-security-policy-e10-s4)
and the architecture record in
[ADR 0023](docs/adr/0023-security-posture-and-csp.md).

## Threat model

The viewer runs on the client, in the host app's origin, with the host's data. The
assets it must protect against:

- **Malicious Data JSON** — values fetched from a backend that may include
  attacker-controlled content (a customer name, a line-item description, an image
  URL).
- **Malicious / mistaken Template JSON** — a template is a portable document that
  may have been authored, edited, or transported by someone other than the host
  developer. Static text, table headers, image `src`s and the watermark caption
  are all treated as untrusted.

The viewer is **front-end only**: it opens no network connections of its own
(beyond the browser fetching allow-listed `<img>` URLs) and executes no
template-supplied code.

## Guarantees

### 1. No code execution — no `eval`, no `new Function`

Template expressions (`binding.expr`, `visibleWhen`, table `cell`/`footer`,
grouping) are evaluated **only** through the sandboxed **JSONata** engine plus an
`Intl`-based formatting layer. There is no `eval`, no `Function` constructor, and
no other host-code-execution primitive anywhere in the product. This is a project
hard rule, enforced by an automated source-scan test
(`security-no-eval.spec.ts`) that fails the build if a dynamic-evaluation call
site ever appears in first-party code.

**Consequence for your CSP:** the viewer runs under a strict `script-src` that
**does not include `'unsafe-eval'`**.

### 2. Every string is escaped where it is rendered as markup

Text reaches the DOM in exactly two ways, both safe:

- In the **Angular components**, all text is bound via interpolation (`{{ }}`),
  which HTML-escapes. There is no `[innerHTML]`, `insertAdjacentHTML`,
  `document.write`, or `bypassSecurityTrust*` anywhere; the one `Renderer2` use
  sets fixed `data-*` attributes only.
- In the **headless HTML serializer** (used for PDF export and visual-regression
  snapshots) every text node is escaped with `escapeText` and every attribute
  value with `escapeAttr`.

A `<script>`, `<img onerror=…>`, or `"><svg onload=…>` planted in the data or the
template is emitted as inert **text**, never as live markup. This is proven by the
`security-xss.spec.ts` suite, which drives the real pipeline with attack payloads
in both data and template and asserts the output contains no executable element,
no inline `on*` handler, and no dangerous-scheme URL.

### 3. Image URLs are allow-listed

Every image source — whether a static template `src` or a value from a data
binding, for both element images and the watermark — passes through
`sanitizeImageUrl` before it becomes an `<img src>`:

- **Allowed:** `http:` / `https:` absolute URLs, `data:image/<type>` URIs, and
  scheme-relative (`//host/…`) or relative (`/path`, `./…`) URLs.
- **Blocked (the `<img>` is dropped entirely):** `javascript:`, `vbscript:`,
  `file:`, non-image `data:` URIs (e.g. `data:text/html`), and any other explicit
  scheme. The check is case-insensitive and strips control characters and
  whitespace, so obfuscated schemes (`Java\tScript:…`) are also blocked.

The value is _additionally_ subject to Angular's built-in URL sanitizer on the
`[src]` binding in the component path — defence in depth.

### 4. Style isolation

The viewer uses `ViewEncapsulation.Emulated` and cannot leak styles into the host;
an opt-in Shadow-DOM surface (`<rdr-report-surface>`) provides a hard boundary
against hostile host CSS. See
[ADR 0009](docs/adr/0009-renderer-style-isolation.md) and the README's _Style
isolation_ section.

## Content-Security-Policy guidance

The viewer is designed to run under a strict CSP. Recommended directives for a
host app that embeds it:

| Directive                  | Recommendation                                                                                                                                                    | Why                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `script-src`               | your app's policy — **`'unsafe-eval'` is not required**                                                                                                           | The viewer never evaluates code; JSONata is sandboxed.                                                                   |
| `style-src`                | allow the viewer's styles — either `'unsafe-inline'`, or Angular's CSP **nonce** (`ngCspNonce`) plus `'unsafe-inline'` for the report's inline `style` attributes | The renderer positions every element with an inline `style` attribute, and Angular injects component `<style>` elements. |
| `img-src`                  | the origins you serve report images from, plus `data:` if you use `data:image` logos                                                                              | The viewer only ever emits allow-listed `http(s)`/`data:image` `<img>` URLs.                                             |
| `connect-src`              | not required by the viewer                                                                                                                                        | It makes no network requests of its own.                                                                                 |
| `frame-src` / `object-src` | `'none'`                                                                                                                                                          | The viewer never emits frames, objects, or embeds.                                                                       |

A concrete starting policy (tighten to your app):

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  img-src 'self' https: data:;
  object-src 'none';
  frame-src 'none';
  base-uri 'self'
```

> **On inline styles.** The report is an absolutely-positioned document, so each
> element carries an inline `style` attribute; these are governed by `style-src`
> (`style-src-attr`). If your policy forbids `'unsafe-inline'` for styles, use
> Angular's CSP nonce support (`ngCspNonce`) for the component `<style>` elements
> and permit inline style _attributes_. A future enhancement may emit positions
> through nonce-able stylesheets; today, inline style attributes are required.

## Dependency-audit policy

CI runs a dependency-audit gate (`.github/workflows/security.yml` →
`pnpm audit --prod`) scoped to the **production** dependency graph — what a host
app actually installs when it depends on the published packages. The build fails
on any **new** production advisory, so a vulnerable runtime dependency cannot land
unreviewed.

### Triaged advisories

The only production-graph advisories today are in the **Angular framework**
packages (`@angular/common` / `@angular/core` / `@angular/compiler`), reached
transitively through `@angular/cdk`. These are **host-controlled peer
dependencies**: `@rendara/report-viewer` declares Angular as a peer (`>=20`), so a
consuming app resolves and patches Angular on its own schedule. They are triaged
in `package.json` under `pnpm.auditConfig.ignoreGhsas` with this rationale, and
the remediation is a workspace/host Angular patch bump (to ≥ 21.2.17), tracked as
a maintenance follow-up rather than a code change here:

| GHSA                  | Package(s)                           | Notes                                                            |
| --------------------- | ------------------------------------ | ---------------------------------------------------------------- |
| `GHSA-39pv-4j6c-2g6v` | `@angular/common`                    | `HttpTransferCache` — SSR/`HttpClient`; the viewer uses neither. |
| `GHSA-48r7-hpm6-gfxm` | `@angular/common`                    | Angular framework; host-controlled peer.                         |
| `GHSA-q6f4-qqrg-jv6x` | `@angular/common`                    | Angular framework; host-controlled peer.                         |
| `GHSA-p3vc-36g9-x9gr` | `@angular/common`                    | Angular framework; host-controlled peer.                         |
| `GHSA-rgjc-h3x7-9mwg` | `@angular/core`                      | Angular framework; host-controlled peer.                         |
| `GHSA-f3m7-gqxr-g87x` | `@angular/core`, `@angular/compiler` | Angular framework; host-controlled peer.                         |
| `GHSA-58w9-8g37-x9v5` | `@angular/compiler`                  | Angular framework; host-controlled peer.                         |
| `GHSA-692r-grfm-v8x7` | `@angular/core`                      | Angular framework; host-controlled peer.                         |

Advisories confined to **dev/build tooling** (bundlers, dev servers, test
runners) do not ship to consumers and are outside the `--prod` gate; they are
tracked and cleared through routine dependency maintenance.

## Reporting a vulnerability

Please report security issues **privately** — do not open a public issue.
Open a private security advisory on the repository (GitHub → _Security_ →
_Report a vulnerability_) or contact the maintainers directly. We aim to
acknowledge within a few business days and will coordinate a fix and disclosure
timeline with you.
