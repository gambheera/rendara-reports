import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Lazy-load guard for the PDF exporter (E10-S3).
 *
 * The story requires the viewer to lazy-load its heavy bits — the default PDF
 * exporter and, behind it, the renderer's ~1k-line PDF byte path — so they stay
 * out of the component's eager load path and are fetched only when a host actually
 * exports. That boundary is a dynamic `import('./default-pdf-exporter')` inside the
 * export handler; a plain static `import ... from './default-pdf-exporter'` would
 * silently pull the code back into the eager graph. This test pins the boundary at
 * the source level (a bundler-independent guarantee we control), so a refactor that
 * re-statically-imports it fails here first. The *functional* proof that export
 * still works through the dynamic import lives in the component suite
 * (`report-viewer.spec.ts`).
 *
 * Vitest runs with the working directory at the package root (see
 * `docs-consistency.spec.ts`), so the source resolves directly beneath it.
 */
describe('E10-S3 · the PDF exporter is lazy-loaded, not eagerly imported', () => {
  const source = readFileSync(
    join(process.cwd(), 'src', 'lib', 'report-viewer', 'report-viewer.ts'),
    'utf8',
  );

  it('loads the default exporter through a dynamic import()', () => {
    expect(source).toMatch(/import\(\s*['"]\.\/default-pdf-exporter['"]\s*\)/);
  });

  it('does not statically import the default exporter (which would defeat the lazy boundary)', () => {
    // A static `import ... from './default-pdf-exporter'` — the dynamic `import(...)`
    // form has no `from`, so it is not matched here.
    expect(source).not.toMatch(/import\b[^;]*\bfrom\s+['"]\.\/default-pdf-exporter['"]/);
  });

  it('does not statically import the renderer PDF byte path either', () => {
    // The heavy `renderDocumentToPdf` must only be reachable behind the lazy
    // exporter, never imported directly by the component.
    expect(source).not.toContain('renderDocumentToPdf');
  });
});
