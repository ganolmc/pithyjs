/**
 * Guards the BUILT `dist/palette.js` artifact, not the `src/` sources.
 *
 * Every other suite resolves `@pithyjs/design-system/palette` through a vitest
 * alias to `src/`, so nothing else would notice if the esbuild bundle stopped
 * being Node-loadable or started reaching for the DOM. That artifact is the
 * entire justification for the subpath: Vite's config bundler externalizes bare
 * specifiers to a resolved filesystem path that **Node** then imports, so a
 * regression here breaks every `vite.config.ts` in the repo and in consumer apps
 * while the rest of the suite stays green.
 *
 * Skipped (not failed) when the artifact is absent, so a fresh clone that has
 * not run `pnpm --filter "./packages/*" build` yet does not get a confusing red.
 */

import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const DIST_PALETTE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../dist/palette.js'
);

const built = existsSync(DIST_PALETTE);

describe.skipIf(!built)('built dist/palette.js artifact', () => {
  // @codex:example pithy.design-system.palette
  it('exposes themeToCss and resolveTheme and produces real CSS', async () => {
    const mod = await import(pathToFileURL(DIST_PALETTE).href);

    expect(typeof mod.themeToCss).toBe('function');
    expect(typeof mod.resolveTheme).toBe('function');

    const css = mod.themeToCss(mod.resolveTheme(undefined), {
      defaultMode: 'light',
    });

    expect(css.length).toBeGreaterThan(0);
    expect(css).toContain('--color-primary');
    expect(css).toContain(':root:not([data-theme])');
  });

  it('honours a seed through the built artifact', async () => {
    const mod = await import(pathToFileURL(DIST_PALETTE).href);

    const plain = mod.themeToCss(mod.resolveTheme(undefined), {});
    const seeded = mod.themeToCss(
      mod.resolveTheme({ seed: { primary: '#e11d48' } }),
      {}
    );

    expect(seeded).not.toBe(plain);
    expect(seeded).toContain('--color-primary');
  });

  it('loads in a bare Node process (the path Vite config loading takes)', () => {
    // Reproduces the exact failure mode that made the package root unusable:
    // Node — not a bundler, not vitest — importing the resolved file. A DOM
    // reference at module scope, or any un-bundled bare/extensionless import,
    // fails here.
    const script = `
      const m = await import(${JSON.stringify(pathToFileURL(DIST_PALETTE).href)});
      if (typeof document !== 'undefined') throw new Error('DOM present; not a bare Node env');
      const css = m.themeToCss(m.resolveTheme(undefined), { defaultMode: 'light' });
      if (!css.includes('--color-primary')) throw new Error('no palette emitted');

      // Exercise designSystemToCss too, not just the palette. It roughly doubles
      // this artifact's dependency graph (typography / a11y / borders / shadows /
      // radius / spacing / motion / iconography / layout), and a DOM reference
      // reached only from INSIDE its call graph — rather than at module scope —
      // would pass an import-only check and still break every vite.config load.
      //
      // Every category is probed, not just two: each now routes through its own
      // shared \`*-vars.ts\` resolver, and those resolvers sit right next to the
      // DOM-dependent code they were split out of (shadow tinting reads
      // \`getComputedStyle\`; motion reads \`matchMedia\`). A resolver that
      // accidentally reaches for either is invisible everywhere except here.
      const t = m.designSystemToCss(
        {
          typography: { bodyFont: 'Inter' },
          shadows: { preset: 'elevated' },
          radius: { preset: 'bubble' },
          spacing: { density: 'compact' },
          motion: { preset: 'snappy' },
          iconography: { preset: 'spacious', scaleFactor: 1.4 },
        },
        { defaultMode: 'light' }
      );
      for (const token of [
        '--font-family-body',
        '--shadow-sm',
        '--radius-md',
        '--space-md',
        '--motion-duration-normal',
        '--icon-size-md',
        '--focus-ring-width',
        '--border-width-thin',
      ]) {
        if (!t.includes(token)) throw new Error('token not emitted: ' + token);
      }
      process.stdout.write('OK');
    `;

    const out = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', script],
      { encoding: 'utf-8', timeout: 30_000 }
    );

    expect(out.trim()).toBe('OK');
  }, 30_000);
});
