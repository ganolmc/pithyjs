// @vitest-environment node

/**
 * Regression guard for BUG-013 — the declared typography style entry points.
 *
 * `@pithyjs/design-system/typography/styles` is the entry its own docblock
 * calls "Option 1: Import everything (recommended)", and it did not compile:
 * `index.scss` pulled `./tokens/typography`, a path that has never existed
 * (the tokens partial is `styles/_tokens.scss`). The failure is invisible from
 * a bundler — Vite drops an unresolvable stylesheet and still reports a
 * successful build — so the only way to see it is to compile the entry the way
 * a consumer's bundler would and look at the emitted CSS. That is what this
 * file does.
 *
 * The second half of the same bug is resolution, not compilation: the export
 * map pointed `./typography/styles/base` at a DIRECTORY, and `exports` has no
 * directory-index resolution. Apps in this repo alias every `@pithyjs` package
 * straight to its `src`, so the export map is never exercised locally — only a
 * test that calls `require.resolve` can see it. Hence both assertions here.
 *
 * Node environment on purpose: Sass's importer API type-checks the URL it is
 * handed against the ambient `URL`, which jsdom replaces with its own class.
 * `sass` is a hoisted root devDependency, imported dynamically so only this
 * file pays for it.
 *
 * Guard test: no `@codex:example` marker and no `@codexApi` — it adds no
 * exports and documents no public API.
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const repoRoot = (() => {
  let dir = process.cwd();
  while (!existsSync(join(dir, 'packages', 'design-system'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('repo root not found');
    dir = parent;
  }
  return dir;
})();

const designSystemRoot = join(repoRoot, 'packages', 'design-system');

/**
 * Resolve `@pithyjs/*` specifiers the way a consumer's bundler does: the
 * package export map first, falling back to `packages/<pkg>/src/<rest>` (how
 * every app in this repo aliases the workspace). The fallback covers internal
 * specifiers the export map does not declare.
 *
 * CURRENTLY INERT — `findFileUrl` never fires, because nothing reachable from
 * the typography tree `@use`s a bare `@pithyjs/` specifier; every import there
 * is relative. It is carried over from the ui-kit precedent, where the same
 * importer is load-bearing, and kept here so that adding one such `@use` fails
 * on the SCSS, not on a missing importer. Delete it if you would rather the
 * absence of cross-package specifiers be enforced instead.
 */
function pithyImporter() {
  const require = createRequire(
    join(designSystemRoot, 'src', 'typography', 'styles', 'index.scss')
  );
  return {
    findFileUrl(url: string) {
      if (!url.startsWith('@pithyjs/')) return null;
      try {
        return pathToFileURL(require.resolve(url));
      } catch {
        const [, pkg, ...rest] = url.split('/');
        return pathToFileURL(join(repoRoot, 'packages', pkg, 'src', ...rest));
      }
    },
  };
}

describe('@pithyjs/design-system typography style entry points', () => {
  it('compiles the declared entry and emits the base element rules', async () => {
    const sass = await import('sass');
    const { css } = sass.compile(
      join(designSystemRoot, 'src/typography/styles/index.scss'),
      { importers: [pithyImporter()] }
    );

    // The whole point of the entry: element-level rules a consumer would
    // otherwise have to reach for through an undeclared deep path.
    expect(css).toMatch(/(^|\n)a\s*\{/);
    expect(css).toMatch(/(^|\n)hr\s*\{/);
    expect(css).toMatch(/(^|\n)blockquote\s*\{/);
    expect(css).toMatch(/(^|\n)pre\s*\{/);

    // …and the utilities layer the entry also promises.
    expect(css).toContain('.u-text-');
  }, 20000);

  // The entry is documented as CSS-Only Mode, "Zero JavaScript, SSR-friendly"
  // (packages/design-system/README.md). That is only true if it ships the custom
  // properties its own rules consume — with no JS there is no manager to write
  // them. `--inline-code-font-size` is the sharpest case: `typography-vars.ts`
  // states the runtime manager NEVER writes it in any mode, so before this it
  // resolved nowhere at all and the `code` rule silently inherited.
  it('ships the custom properties its rules depend on, for the zero-JS mode', async () => {
    const sass = await import('sass');
    const { css } = sass.compile(
      join(designSystemRoot, 'src/typography/styles/index.scss'),
      { importers: [pithyImporter()] }
    );

    // Written by the runtime manager AND needed without it.
    expect(css).toContain('--base-font-size:');
    // Never written by the manager in any mode — static emission is the only
    // delivery path this token has.
    expect(css).toContain('--inline-code-font-size:');

    // EVERY property the entry references must resolve from the documented
    // CSS-Only import set. No ownership filter — that filter was the bug.
    //
    // It exempted anything typography does not itself define, justified by
    // "CSS-Only Mode imports colors/styles alongside, so those resolve there".
    // That justification was wrong, and measuring it is what showed it:
    // `colors/styles` emits 92 custom properties and NOT ONE of
    // `--radius-*`, `--border-width-*`, `--border-style-solid`, `--focus-ring-*`
    // or `--motion-*`. Twelve of the eighteen cross-layer references were
    // unresolved in the exact setup the README calls "Zero JavaScript,
    // SSR-friendly" — and the filter hid every one of them.
    //
    // All eighteen do resolve, but only across FIVE entries. So the honest
    // check is to compile the documented set and require the union to cover
    // every reference. It stays true as tokens move between layers, and a new
    // reference to something no documented entry provides fails here rather
    // than in a browser.
    const documentedCssOnlyImports = [
      'src/colors/styles/index.scss',
      'src/radius/styles/index.scss',
      'src/borders/styles/index.scss',
      'src/a11y/styles/index.scss',
      'src/motion/styles/index.scss',
    ];

    const defined = new Set(
      [...css.matchAll(/(^|[\s;{])(--[a-z0-9-]+)\s*:/g)].map(m => m[2])
    );
    for (const entry of documentedCssOnlyImports) {
      const { css: layerCss } = sass.compile(join(designSystemRoot, entry), {
        importers: [pithyImporter()],
      });
      for (const [, , name] of layerCss.matchAll(
        /(^|[\s;{])(--[a-z0-9-]+)\s*:/g
      )) {
        defined.add(name);
      }
    }

    // `var\(\s*--x`, NOT `var\(--x\)`. The closing paren in the tighter form
    // matches only the NO-FALLBACK shape, which silently exempted 29 references
    // written as `var(--x, fallback)`.
    const referenced = new Set(
      [...css.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map(m => m[1])
    );

    const unresolved = [...referenced].filter(v => !defined.has(v)).sort();
    expect(unresolved).toEqual([]);
  }, 20000);

  // The base subpath deliberately does NOT carry the properties: an app that
  // emits tokens another way (gliora-dashboard, via designSystemPlugin) takes
  // this layer without a second copy of every custom property.
  it('keeps the base subpath free of custom properties', async () => {
    const sass = await import('sass');
    const { css } = sass.compile(
      join(designSystemRoot, 'src/typography/styles/base/index.scss'),
      { importers: [pithyImporter()] }
    );

    expect(css).not.toMatch(/(^|[\s;{])--[a-z0-9-]+\s*:/);
  }, 20000);

  it('compiles the base subpath on its own', async () => {
    const sass = await import('sass');
    const { css } = sass.compile(
      join(designSystemRoot, 'src/typography/styles/base/index.scss'),
      { importers: [pithyImporter()] }
    );
    expect(css).toMatch(/(^|\n)blockquote\s*\{/);
  }, 20000);

  it.each(['./colors/styles/mixins', './typography/styles/mixins'])(
    'compiles the %s entry without emitting rules',
    async key => {
      const sass = await import('sass');
      const require = createRequire(join(designSystemRoot, 'package.json'));
      const { css } = sass.compile(
        require.resolve(key.replace('.', '@pithyjs/design-system')),
        { importers: [pithyImporter()] }
      );
      expect(css.replace(/\/\*[\s\S]*?\*\//g, '').trim()).toBe('');
    },
    20000
  );

  it.each([
    [
      '@include m.fluid-font-size(32px, 56px)',
      'font-size:clamp(32px,27.2px + 1.5vw,56px)',
    ],
    [
      '@include m.fluid-font-size(2rem, 3.5rem)',
      'font-size:clamp(2rem,1.7rem + 1.5vw,3.5rem)',
    ],
    [
      '@include m.fluid-property(padding, 1rem, 3rem)',
      'padding:clamp(1rem,.6rem + 2vw,3rem)',
    ],
    [
      '@include m.fluid-font-size(56px, 32px)',
      'font-size:clamp(32px,60.8px - 1.5vw,56px)',
    ],
    [
      '@include m.fluid-property(margin, -1rem, -3rem)',
      'margin:clamp(-3rem,-0.6rem - 2vw,-1rem)',
    ],
    [
      '@include m.fluid-property(padding, 0, 3rem)',
      'padding:clamp(0rem,-0.6rem + 3vw,3rem)',
    ],
    [
      '@include m.fluid-property(padding, 0, 48px)',
      'padding:clamp(0px,-9.6px + 3vw,48px)',
    ],
    ['font-size: m.modular-scale(3, 1rem, 1.25)', 'font-size:1.953125rem'],
    ['font-size: m.modular-scale(-1)', 'font-size:.8333333333rem'],
  ])('%s emits %s', async (source, expected) => {
    const sass = await import('sass');
    const deprecations: string[] = [];
    const { css } = sass.compileString(
      `@use '@pithyjs/design-system/typography/styles/mixins' as m; .a { ${source}; }`,
      {
        importers: [pithyImporter()],
        style: 'compressed',
        logger: { warn: message => void deprecations.push(message) },
      }
    );
    expect(css).toBe(`.a{${expected}}`);
    expect(deprecations).toEqual([]);
  });

  it.each([
    ['m.fluid-font-size(2em, 3em)', /px or rem/],
    [
      'm.fluid-property(padding, 1rem, 3rem, 25rem, 75rem)',
      /viewports take px/,
    ],
    ['m.fluid-property(padding, 1rem, 3rem, 400px, 400px)', /must differ/],
    ['m.fluid-font-size(2rem, 36px)', /one unit/],
  ])('rejects @include %s', async (call, message) => {
    const sass = await import('sass');
    expect(() =>
      sass.compileString(
        `@use '@pithyjs/design-system/typography/styles/mixins' as m; .a { @include ${call}; }`,
        { importers: [pithyImporter()] }
      )
    ).toThrow(message);
  });

  it('isolate-theme resets every --color-* token the design system defines', async () => {
    const sass = await import('sass');
    const { css } = sass.compileString(
      `@use '@pithyjs/design-system/colors/styles/mixins' as m; @include m.isolate-theme('.widget');`,
      { importers: [pithyImporter()], style: 'compressed' }
    );
    const reset = new Set(
      [...css.matchAll(/(--color-[a-z0-9-]+):initial/g)].map(m => m[1])
    );

    const manifest = JSON.parse(
      readFileSync(
        join(designSystemRoot, 'src/manifest/_generated/token-names.json'),
        'utf-8'
      )
    );
    const defined = new Set(
      JSON.stringify(manifest).match(/--color-[a-z0-9-]+/g) ?? []
    );
    expect(defined.size).toBeGreaterThan(100);
    expect([...defined].filter(name => !reset.has(name))).toEqual([]);
    expect(css.startsWith('.widget{all:initial;')).toBe(true);
  });

  it.each(['./colors/styles', './typography/styles'])(
    'resolves every declared %s key to a real file',
    prefix => {
      const pkg = JSON.parse(
        readFileSync(join(designSystemRoot, 'package.json'), 'utf-8')
      ) as { exports: Record<string, string> };

      const keys = Object.keys(pkg.exports).filter(
        k => k === prefix || k.startsWith(`${prefix}/`)
      );
      // Guard the guard: if the keys are renamed away, this must not pass vacuously.
      expect(keys.length).toBeGreaterThan(1);

      const require = createRequire(join(designSystemRoot, 'package.json'));
      for (const key of keys) {
        const specifier = key.replace('.', '@pithyjs/design-system');
        const resolved = require.resolve(specifier);
        expect(resolved.endsWith('.scss'), `${specifier} → ${resolved}`).toBe(
          true
        );
        expect(existsSync(resolved), `${specifier} → ${resolved}`).toBe(true);
      }
    }
  );

  it('ships the typography styles directory to npm consumers', () => {
    const pkg = JSON.parse(
      readFileSync(join(designSystemRoot, 'package.json'), 'utf-8')
    ) as { files: string[] };
    expect(pkg.files).toContain('src/typography/styles');
  });
});
