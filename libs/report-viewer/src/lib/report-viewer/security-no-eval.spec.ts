import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * No-`eval` / no-`new Function` source gate (E10-S4, brief §6 + a project hard
 * rule). Template expressions run **only** through the sandboxed JSONata engine;
 * the product must never reach for `eval`, the `Function` constructor, or any
 * other host-code-execution primitive. Individual modules document this in prose,
 * but prose can rot — this scan turns the guarantee into an enforced, regression-
 * proof test: it reads every first-party `.ts` source file (all `src` dirs under
 * `libs` and `apps`, excluding tests, stories, and generated output) and fails if
 * a dynamic-evaluation **call site** appears in real code.
 *
 * Doc comments legitimately mention `` `eval` `` / `` `new Function` `` (without
 * parentheses); to avoid flagging those, each file is stripped of block comments,
 * line comments, and string / template-literal contents before the call-form
 * patterns are matched — so only genuine calls are caught. Stripping can only ever
 * cause a *false positive* (a failed build a developer resolves), never a false
 * negative that lets real `eval` through, because anything it removes was either a
 * comment or a string and therefore not executable code.
 */

/** Walks up from `process.cwd()` to the workspace root (the dir holding `nx.json`). */
function workspaceRoot(): string {
  let dir = process.cwd();
  while (!existsSync(join(dir, 'nx.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('workspace root (nx.json) not found');
    dir = parent;
  }
  return dir;
}

/** Directory names never worth scanning (deps, build output, caches, snapshots). */
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.nx', '__snapshots__', 'tmp']);

/** Collects first-party TypeScript source files (excluding specs, stories, and `.d.ts`). */
function collectSourceFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full);
      } else if (
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.spec.ts') &&
        !entry.name.endsWith('.stories.ts') &&
        !entry.name.endsWith('.d.ts')
      ) {
        out.push(full);
      }
    }
  };
  for (const base of ['libs', 'apps']) {
    const dir = join(root, base);
    if (existsSync(dir)) walk(dir);
  }
  return out;
}

/**
 * Blanks out string and template-literal *contents* on a single line (keeping the
 * delimiters), then drops a trailing `//` line comment — while sparing the `//` in
 * a URL scheme such as `https://`. Good enough to keep the call-form scan focused
 * on executable code; multi-line template literals are rare and, at worst, yield a
 * conservative false positive.
 */
function stripStringsAndLineComment(line: string): string {
  const withoutStrings = line
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
  return withoutStrings.replace(/(^|[^:])\/\/.*$/, '$1');
}

/** Dynamic-evaluation call sites that must never appear in first-party code. */
const FORBIDDEN: readonly { readonly label: string; readonly pattern: RegExp }[] = [
  { label: 'eval(', pattern: /\beval\s*\(/ },
  { label: 'new Function(', pattern: /\bnew\s+Function\s*\(/ },
  { label: 'Function( constructor call', pattern: /\bFunction\s*\(/ },
];

/** Finds every forbidden call site in `source`, reported as `path:line  label`. */
function findViolations(source: string, relPath: string): string[] {
  // Blank block comments while preserving newlines, so line numbers stay accurate.
  const noBlockComments = source.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, ' '),
  );
  const violations: string[] = [];
  noBlockComments.split('\n').forEach((rawLine, index) => {
    const code = stripStringsAndLineComment(rawLine);
    for (const { label, pattern } of FORBIDDEN) {
      if (pattern.test(code)) {
        violations.push(`${relPath}:${index + 1}  ${label}`);
      }
    }
  });
  return violations;
}

describe('No eval / new Function in first-party source (E10-S4)', () => {
  const root = workspaceRoot();
  const files = collectSourceFiles(root);

  it('scans a meaningful set of source files (guards against a vacuous pass)', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it('contains no eval(), Function() constructor, or new Function() call site', () => {
    const violations = files.flatMap((file) =>
      findViolations(readFileSync(file, 'utf8'), relative(root, file).replace(/\\/g, '/')),
    );
    expect(violations, `dynamic-evaluation call sites found:\n${violations.join('\n')}`).toEqual(
      [],
    );
  });
});
