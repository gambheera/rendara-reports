# Schema versioning & migration policy (E10-S7)

The Template JSON is **the contract** between the Designer, the Viewer, and
every stored template a customer owns (brief §5). This page is the policy for
changing it. It is binding from **v1.0.0** on.

## Two versions, two jobs

| Version | Lives in | Governs |
| --- | --- | --- |
| **`schemaVersion`** (currently `1.0.0`) | every Template JSON document; `SCHEMA_VERSION` in `@rendara/report-schema` | the shape of the **Template JSON contract** |
| **Package semver** (`@rendara/report-schema`, `@rendara/report-viewer`) | npm | the **API surface** of the published packages |

They move independently: a viewer toolbar fix bumps only the package; a new
element type bumps `schemaVersion` *and* (because types/validators change) the
schema package.

## What counts as a schema change

Any change to what a valid Template JSON *is*: element types and their fields,
page/style/binding models, enums and their allowed values, required-ness,
defaults that affect rendering, `dataTable` columns/groups/aggregates, bands,
watermark config.

**Not** a schema change: validator error wording, doc comments, new exported
helpers, internal refactors.

## The rules (from CLAUDE.md — never violated)

1. **Every schema change bumps `schemaVersion`** and ships in the same PR:
   - the regenerated JSON Schema artifact (`pnpm schema:generate`);
   - a **migration** registered in `MIGRATIONS` (`libs/report-schema/src/lib/migrate.ts`)
     from the previous version, so every existing template keeps loading;
   - updated golden fixtures + round-trip tests (export → re-import must stay
     equivalent, validated by ajv);
   - maintainer **sign-off before merge** — schema changes are never landed
     unilaterally.
2. **`schemaVersion` bumps follow semver semantics:**
   - **patch** (`1.0.0 → 1.0.1`): clarifications with no shape change
     (tightened descriptions, fixed constraint that only rejects
     already-broken documents);
   - **minor** (`1.0.0 → 1.1.0`): additive + backward compatible — new
     *optional* fields, new element types, widened enums. Old documents remain
     valid **as-is** (the migration is an identity step that restamps the
     version);
   - **major** (`1.x → 2.0.0`): anything that changes the meaning or validity
     of existing documents — renames, removals, type changes, new *required*
     fields. Requires a real transforming migration.
3. **Migrations are forward-only and chained.** `migrate(input)` walks
   registered version→version steps until `CURRENT_SCHEMA_VERSION`
   (`0.9.0 → 1.0.0` exists today as the model). There is no downgrade path:
   a newer document handed to an older library fails validation loudly rather
   than rendering wrongly.
4. **Old templates are never orphaned.** The Designer's import dialog and the
   Viewer's template input both run `migrate()` before `validate()` —
   "Older templates are migrated automatically" is a product promise (§12.2).
   A missing/unknown `schemaVersion` produces a friendly
   `RendaraMigrationError`, never a crash.
5. **The published packages' majors track contract breaks.** A `schemaVersion`
   major forces a major of `@rendara/report-schema` (its types change
   incompatibly) and of `@rendara/report-viewer` if rendering behavior of
   existing templates changes.

## How a schema change ships, mechanically

1. PR changes types + validators + `SCHEMA_VERSION`, adds the migration and its
   tests (round-trip: a pre-change fixture migrates, validates, and renders
   identically), regenerates `schema/rendara-template.schema.json`.
2. The PR carries a changeset for `@rendara/report-schema` (and the viewer when
   affected) at the matching semver level.
3. Release flows through the normal pipeline (`docs/tooling/releases.md`):
   `changeset version` → CHANGELOG entries → publish gates → npm.

## Compatibility matrix promise

| Document `schemaVersion` | Library `SCHEMA_VERSION` | Behavior |
| --- | --- | --- |
| equal | — | validated + rendered directly |
| older, migration path exists | newer | `migrate()` upgrades, then validates |
| older, no path | newer | `RendaraMigrationError` (explicit, listed cause) |
| newer | older | validation fails loudly — upgrade the packages (`docs/guides/upgrading.md`) |
