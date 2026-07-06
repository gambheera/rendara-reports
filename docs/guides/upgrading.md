# Integration & upgrade guide (v1.0.0)

How to put Rendara Reports into an Angular host app, and how to move between
released versions safely. The published packages (from **v1.0.0**, E10-S7):

| Package | What you get | Docs |
| --- | --- | --- |
| `@rendara/report-viewer` | the embeddable `<rdr-report-viewer>` standalone component — engine, renderer, and schema **bundled in** | [package README](../../libs/report-viewer/README.md) · [CHANGELOG](../../libs/report-viewer/CHANGELOG.md) |
| `@rendara/report-schema` | framework-agnostic Template JSON types + JSON Schema + `validate()`/`parse()`/`migrate()` — for backends and tooling | [package README](../../libs/report-schema/README.md) · [CHANGELOG](../../libs/report-schema/CHANGELOG.md) |

Most host apps need **only the viewer**. Install the schema package where you
validate or generate templates *outside* Angular (a Node backend, a CLI) — the
viewer already contains it.

## Integrating the viewer

```bash
npm install @rendara/report-viewer
```

Requirements: Angular **>= 20** (`@angular/core` + `@angular/cdk` peers,
standalone/zoneless-friendly, SSR-safe). Then:

```ts
import { ReportViewerComponent } from '@rendara/report-viewer';

@Component({
  imports: [ReportViewerComponent],
  template: `
    <rdr-report-viewer
      [template]="templateJson"
      [data]="dataJson"
      [config]="{ locale: 'en-US' }"
      (rendered)="onRendered($event)"
      (error)="onError($event)"
    />
  `,
})
export class ReportPage {}
```

Your backend's only job is to serve the Template JSON + Data JSON (brief §1).
The complete input/output/theming/toolbar reference — including the `--rdr-*`
CSS token catalog, Shadow-DOM opt-in, PDF export, and CSP guidance — is in the
[viewer README](../../libs/report-viewer/README.md). A working consumer lives
in [`apps/viewer-demo`](../../apps/viewer-demo), which installs the **built
package** exactly as your app would.

## Validating templates on a backend

```ts
import { validate, migrate } from '@rendara/report-schema'; // ESM or require()

const migrated = migrate(storedTemplateJson); // upgrades old schemaVersions
if (migrated.ok) {
  const result = validate(migrated.value);
  // result.ok ? store/serve : reject with result.errors (path-pointed)
}
```

The raw JSON Schema is available as
`@rendara/report-schema/schema.json` for non-TypeScript validators.

## Upgrading between releases

Both packages follow **semver**; each ships a Changesets-generated
`CHANGELOG.md` in the package root (also linked above).

- **patch / minor** (`1.0.x`, `1.x.0`): update and rebuild — no action.
  Minors may *add* API (new inputs, config fields, template capabilities);
  they never break existing usage or stored templates.
- **major** (`2.0.0`): read the CHANGELOG's *Major Changes* section first.
  A major may change the public API and/or the Template JSON contract.

**Stored templates never need hand-editing:** the viewer and the designer run
`migrate()` before `validate()`, so templates exported by any older release
load in newer ones automatically. The contract's own versioning rules —
what bumps `schemaVersion`, what a migration must provide — are the
[schema versioning & migration policy](../schema-versioning.md).

Things to check when bumping the **Angular** major in your host app: the
viewer's peer range is deliberately wide (`>=20`); if your new Angular version
is outside the published range, update `@rendara/report-viewer` first (see the
[compatibility section](../../libs/report-viewer/README.md#compatibility--version-tolerance-e9-s2)
of the README for the tested matrix).

## Version support

- The latest major receives features and fixes.
- The previous major receives critical fixes for **6 months** after a new
  major ships.
- Templates from *any* released `schemaVersion` stay loadable via the
  migration chain — that promise has no expiry.
