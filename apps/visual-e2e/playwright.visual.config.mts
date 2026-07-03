import { defineConfig, devices } from '@playwright/test';

/**
 * Visual-regression Playwright config (E0-S5).
 *
 * Named `playwright.visual.config.mts` (not `playwright.config.mts`) so the
 * `@nx/playwright/plugin` does not infer an `e2e` target — visual regression is
 * a separate `visual` target wired in project.json, kept out of the functional
 * e2e gate. Like the E0-S4 e2e configs it is self-contained (no Nx imports).
 *
 * Determinism: a fixed viewport + device scale, disabled animations, reduced
 * motion and a forced light scheme. The example spec embeds its own font and
 * waits for `document.fonts.ready`, so the only remaining variable is the OS
 * rasterizer — which is why **canonical baselines are Linux-only and generated
 * by CI** (see docs/testing/visual-regression.md). No web server is needed; the
 * fixture is rendered via `page.setContent()`.
 *
 * Cross-browser matrix (E10-S5): render fidelity is verified on the three browser
 * **engines** — Blink (`chromium`, which is what Chrome *and* Edge both ship),
 * Gecko (`firefox`), and WebKit (`webkit`, Safari's engine). Each engine
 * rasterizes differently, so every golden's screen + print snapshot gets its own
 * per-engine baseline via the `{projectName}` path segment
 * (`<name>-<engine>-linux.png`). The determinism knobs below are re-asserted in
 * every project so a device preset can't drift the viewport/scale/scheme.
 * See docs/testing/cross-browser.md.
 */
const isCI = !!process.env['CI'];

/**
 * The environment knobs that keep a screenshot reproducible (the OS rasterizer
 * aside). Held in one const so every engine project re-asserts them *after* its
 * `devices[...]` preset — otherwise a preset (e.g. Desktop Safari's device scale)
 * would silently override them and the per-engine baselines would diverge for the
 * wrong reason.
 */
const determinismKnobs = {
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
} as const;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.visual.spec.ts',
  outputDir: '../../dist/.playwright/apps/visual-e2e/test-output',
  // Commit only `*-linux.png`; `*-win32.png` / `*-darwin.png` are git-ignored.
  snapshotPathTemplate: 'e2e/__screenshots__/{testFileName}/{arg}-{projectName}-{platform}{ext}',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: 0,
  reporter: isCI
    ? [
        ['list'],
        ['html', { outputFolder: '../../dist/.playwright/apps/visual-e2e/report', open: 'never' }],
      ]
    : [['list']],
  use: determinismKnobs,
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      // Small tolerances absorb sub-pixel noise without hiding real regressions.
      maxDiffPixelRatio: 0.01,
      threshold: 0.2,
    },
  },
  projects: [
    // One project per rendering engine. The determinism knobs are re-asserted
    // after the device spread so no preset can override the fixed viewport /
    // device scale / colour scheme the baselines depend on.
    {
      name: 'chromium', // Blink — represents Chrome AND Edge (same engine).
      use: { ...devices['Desktop Chrome'], ...determinismKnobs },
    },
    {
      name: 'firefox', // Gecko.
      use: { ...devices['Desktop Firefox'], ...determinismKnobs },
    },
    {
      name: 'webkit', // WebKit — Safari's engine.
      use: { ...devices['Desktop Safari'], ...determinismKnobs },
    },
  ],
});
