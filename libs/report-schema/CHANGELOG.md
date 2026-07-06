# @rendara/report-schema

## 1.0.0

### Major Changes

- Rendara Reports **v1.0.0** — first stable release (E10-S7).

  The Template JSON contract and the viewer's public API are now **stable** and
  governed by semver:

  - `@rendara/report-schema` — framework-agnostic Template JSON types, generated
    JSON Schema (`schemaVersion` `1.0.0`), ajv-backed `validate()`/`parse()`,
    forward-only `migrate()` runner, and the canonical golden fixtures. Dual
    ESM+CJS, no Angular — usable in any Node backend.
  - `@rendara/report-viewer` — the embeddable `<rdr-report-viewer>` standalone
    Angular component (engine + renderer + schema bundled in): paginated
    WYSIWYG rendering, toolbar (print, PDF export, zoom, page navigation,
    watermark, search, thumbnails), theming via `--rdr-*` CSS custom properties
    with style isolation, localization + RTL, virtualized large reports,
    WCAG 2.2 AA output semantics, and a sandboxed (no `eval`) JSONata binding
    engine. Angular peer range `>=20`.

  From this release on: breaking changes to either package bump the **major**;
  changes to the Template JSON contract bump `schemaVersion` and ship a
  migration so older templates keep loading (see `docs/schema-versioning.md`).
  Upgrade and integration guidance lives in `docs/guides/upgrading.md`.

### Minor Changes

- e073a4f: Add the Template JSON Schema and validator API (E1-S6). Ships a generated
  `TEMPLATE_JSON_SCHEMA` (mirroring the E1-S1…S5 types, also emitted to
  `schema/rendara-template.schema.json`), an ajv-backed
  `validate(template): Result<RendaraTemplate, RendaraValidationError[]>` with
  human-readable, path-pointed errors, and `parse(stringOrObject)`. Structural
  (ajv) checks are layered with the existing focused semantic validators for the
  cross-field/referential rules JSON Schema can't express.
- 9d449e6: Add schema versioning & migrations (E1-S7). Ships a forward-only
  `migrate(input): Result<RendaraTemplate, RendaraMigrationError[]>` runner that
  reads a template's semver `schemaVersion` and chains one-step migrations to the
  current version (`CURRENT_SCHEMA_VERSION`), with an identity pass for an
  already-current template. Migrations clone their input (round-trip stable, no
  mutation); missing, unknown, or non-object inputs return a typed
  `RendaraMigrationError`, never thrown. Includes the `0.9.0 -> 1.0.0` migration
  (injects the page header/footer bands introduced in 1.0). Purely additive — the
  JSON Schema already accepts any semver `schemaVersion`, so no contract change.
- e2c6e3a: Add canonical golden fixtures (E1-S8). Ships three reference templates — each
  paired with a sample Data JSON — exported as `GOLDEN_FIXTURES` plus individual
  `golden{Invoice,Certificate,TabularReport}Template` / `*Data` consts: an
  **invoice** (text + data table + `$sum` column total), a **certificate**
  (absolute layout + image + shapes, no table), and a **tabular report** (large
  grouped table with subtotal aggregates + grand total). Each golden validates
  against the schema and is committed as JSON under
  `fixtures/<name>/{template.json,data.json}` (generated from the in-code source by
  `pnpm fixtures:generate`; a test guards against drift). Purely additive — these
  become the shared basis for later pagination/render/visual tests.
- d6cc3a1: Make `@rendara/report-schema` a standalone, framework-agnostic, publishable
  package (E9-S3). The build no longer uses the Angular toolchain (ng-packagr):
  `tools/bundle-schema.mjs` produces a dual **ESM + CommonJS** package (`import`
  and `require` both work in plain Node), a flattened type-declarations entry, and
  ships the raw JSON Schema artifact (exposed as the `./schema.json` subpath). The
  emitted manifest drops ng-packagr's publish-blocking `prepublishOnly` guard and
  the spurious `tslib` dependency; runtime deps stay exactly `ajv` + `ajv-formats`.
  A new `pack` target gates the contract: `verify-schema-pack` (tarball/manifest
  shape, no Angular) and `verify-schema-node` (imports + validates a golden in both
  ESM and CJS). The exported API is unchanged — types, `TEMPLATE_JSON_SCHEMA`,
  `validate`/`parse`, migrations and golden fixtures — so this is purely a
  packaging change for backend/template-tooling consumers.
