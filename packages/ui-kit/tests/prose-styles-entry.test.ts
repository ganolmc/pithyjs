// @vitest-environment node
/**
 * What a consumer of the PUBLISHED package actually gets for `<Prose>`.
 *
 * <Prose> is deliberately thin: `prose.scss` carries only the component hook and
 * every element rule lives in the design-system `.u-prose` utility. That makes
 * the delivery path — the `@pithyjs/ui-kit/styles` entry — load-bearing, and it
 * is the one thing no DOM test can see. So this file resolves and COMPILES the
 * entry exactly as a consumer's bundler would.
 *
 * Node environment on purpose: Sass's importer API type-checks the URL it is
 * handed against the ambient `URL`, which jsdom replaces with its own class.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { compileStylesEntry, repoRoot } from './helpers/styles-entry';

/* ------------------------------------------------------------------ */
/*  The published styles entry must actually ship prose's CSS          */
/* ------------------------------------------------------------------ */

describe('@pithyjs/ui-kit/styles ships the prose rules', () => {
  const read = (rel: string) => readFileSync(join(repoRoot, rel), 'utf-8');

  // REGRESSION: <Prose> declares only a component hook and takes every element
  // rule from the design-system `.u-prose` utility — which the styles entry
  // never pulled. A consumer installing from npm and importing
  // `@pithyjs/ui-kit/styles` got prose at BROWSER DEFAULTS, and the JIT plugin
  // could not rescue them (ui-kit ships `files: ["dist"]`, and the plugin's
  // walk() skips dist). Every other component degrades only in token values.
  it('forwards the design-system typography utilities', () => {
    const entry = read('packages/ui-kit/src/styles/index.scss');
    expect(entry).toMatch(
      /@(?:use|forward)\s+'@pithyjs\/design-system\/typography\/styles\/utilities'/
    );
  });

  it('resolves that specifier through the design-system export map', () => {
    // The export map pointed at a DIRECTORY, which Node/Vite cannot resolve —
    // the @use above would have failed for every npm consumer.
    const require = createRequire(
      join(repoRoot, 'packages/ui-kit/package.json')
    );
    const resolved = require.resolve(
      '@pithyjs/design-system/typography/styles/utilities'
    );
    expect(resolved.endsWith('.scss')).toBe(true);
    expect(existsSync(resolved)).toBe(true);
  });

  // The two tests above pin the SOURCE and the RESOLUTION; only compiling the
  // entry proves an app actually gets the rules. (The first attempt at this fix
  // did resolve — and failed to compile: both design-system pulls default to the
  // `utilities` namespace, which is a hard Sass error.)
  it('compiles the styles entry and emits the prose rules', async () => {
    const css = await compileStylesEntry();
    expect(css).toContain('.u-prose');
    // …the element rules themselves, not just the container class.
    expect(css).toMatch(/\.u-prose :where\(blockquote\)/);
    expect(css).toContain('.u-prose-lg');
  }, 20000);

  it('does not fork the element rules into the component SCSS', () => {
    // The fix must forward the single source, not add a THIRD copy of the rules
    // (SCSS + JIT generator is already two).
    const componentScss = read(
      'packages/ui-kit/src/atoms/content/prose/prose.scss'
    );
    expect(componentScss).not.toContain(':where(');
    expect(componentScss).not.toContain('.u-not-prose');
  });
});
