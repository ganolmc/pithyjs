/**
 * The JIT utility scan must not read ui-kit's generated registry projection.
 *
 * `registry/docs.ts` NAMES utility classes in example assertions ("has
 * u-icon-sm class"). The collector cannot tell a quoted name in prose from one
 * in a real class map, so every such word became an `!important` rule in the
 * app's entry CSS — and `.u-icon-sm` outweighs Toast's own icon sizing, which
 * pinned Studio's toast icons at 16px at every viewport.
 */

import { describe, it, expect } from 'vitest';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { designSystemPlugin } from '../src/designSystemPlugin/plugin';
import {
  RESOLVED_VIRTUAL_MODULE_ID,
  type DesignSystemPluginOptions,
} from '../src/designSystemPlugin/types';

type Hook =
  | ((...a: unknown[]) => unknown)
  | { handler?: (...a: unknown[]) => unknown };

/** Feeds one module through `transform`, then reads the virtual CSS. */
function cssAfterTransform(
  id: string,
  code: string,
  opts: DesignSystemPluginOptions = {}
): string {
  const plugin = designSystemPlugin({ jit: true, ...opts });
  const call = <T>(name: keyof typeof plugin, ...args: unknown[]): T => {
    const hook = plugin[name] as Hook | undefined;
    const handler = typeof hook === 'function' ? hook : hook?.handler;
    return (handler as (...a: unknown[]) => T)?.call(
      {} as never,
      ...(args as [])
    );
  };

  call('configResolved', { command: 'build', root: '/project' });
  call('buildStart', {});
  call('transform', code, id);
  return call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
}

const ASSERTION_PROSE = `
export const REGISTRY_DOCS = {
  "ui.toast": { examples: [{ id: "x", assertions: ["has u-icon-sm class", "has u-line-clamp-3 class"] }] },
};
`;

/**
 * A ui-kit-shaped source tree, under whatever directory name is asked for.
 *
 * `Icon.ts` is the control in every case below: it holds a REAL utility map, so
 * it must still be collected. An exclusion that swallowed the whole aliased
 * tree would also pass "the registry is skipped".
 */
function fakeUiKit(dirName: string) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ds-scan-')));
  const src = join(root, dirName, 'src');
  const app = join(root, 'app');
  mkdirSync(join(src, 'registry'), { recursive: true });
  mkdirSync(join(src, 'atoms'), { recursive: true });
  mkdirSync(join(app, 'src'), { recursive: true });
  // The app-source control, for the cases where the aliased walk root IS the
  // registry: `Icon.ts` is then out of reach, so only this proves the scan
  // still ran at all.
  writeFileSync(join(app, 'src', 'App.ts'), `const C = 'u-icon-lg';\n`);
  writeFileSync(
    join(src, 'atoms', 'Icon.ts'),
    `const S = { sm: 'u-icon-sm' };\nexport default S;\n`
  );
  writeFileSync(
    join(src, 'registry', 'docs.ts'),
    `export const REGISTRY_DOCS = { x: ["has u-line-clamp-3 class"] };\n`
  );
  writeFileSync(
    join(src, 'registry', 'index.ts'),
    `export { REGISTRY_DOCS } from './docs';\n`
  );
  return { root, src, app };
}

type AliasEntry = { find: string | RegExp; replacement: string };

/** Runs a full scan with the given ui-kit aliases, and returns the CSS. */
function cssForAliases(
  aliases: AliasEntry[],
  appRoot: string,
  transformId?: string,
  transformCode = `export const D = { x: ["has u-line-clamp-3 class"] };`,
  opts: {
    extensions?: string[];
    include?: string[];
    mainFields?: string[];
  } = {}
) {
  const plugin = designSystemPlugin({ jit: true, include: opts.include });
  const call = <T>(name: keyof typeof plugin, ...args: unknown[]): T => {
    const hook = plugin[name] as Hook | undefined;
    const handler = typeof hook === 'function' ? hook : hook?.handler;
    return (handler as (...a: unknown[]) => T)?.call(
      {} as never,
      ...(args as [])
    );
  };

  call('configResolved', {
    command: 'build',
    root: appRoot,
    resolve: {
      alias: aliases,
      extensions: opts.extensions,
      mainFields: opts.mainFields,
    },
  });
  call('buildStart', {});
  if (transformId) call('transform', transformCode, transformId);
  return call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
}

const FLAT_PROSE = `export const D = { x: ["has u-tracking-wide class"] };`;

/**
 * A directory holding one generated module next to one real component.
 *
 * The module's prose names `u-tracking-wide`, not the `u-line-clamp-3` that
 * `fakeUiKit`'s own `registry/docs.ts` carries: a case about THIS module must
 * not be satisfied by that unrelated file being excluded.
 */
function flatTree(root: string, name: string, moduleFile: string): string {
  const dir = join(root, name, 'src');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, moduleFile), `${FLAT_PROSE}\n`);
  writeFileSync(join(dir, 'Widget.ts'), `const S = { b: 'u-font-bold' };\n`);
  return dir;
}

/** The common case: one exact `@pithyjs/ui-kit` alias. */
function cssForAlias(alias: string, appRoot: string, transformId?: string) {
  return cssForAliases(
    [{ find: '@pithyjs/ui-kit', replacement: alias }],
    appRoot,
    transformId
  );
}

/**
 * The alias may point anywhere, so the exclusion is derived from the RESOLVED
 * ui-kit directory rather than from the word "ui-kit" in the path. Every case
 * here leaks `u-line-clamp-3` when the resolved-root half is removed, and the
 * last one leaks when only the realpath spelling is removed.
 */
describe('design system utility scan: an aliased ui-kit', () => {
  it('skips the registry under a directory named nothing like ui-kit', () => {
    const { root, src } = fakeUiKit('pithy-ui');
    const css = cssForAlias(src, join(root, 'app'));
    expect(css).not.toContain('u-line-clamp-3');
    expect(css).toContain('u-icon-sm');
  });

  it('skips it when the alias is a symlink', () => {
    // The link has to END in `src`: the default `include` is `src/**/*.ts`, so
    // a link named anything else is skipped for an unrelated reason and the
    // case would prove nothing.
    const { root, src } = fakeUiKit('pkg');
    mkdirSync(join(root, 'vendor'), { recursive: true });
    const link = join(root, 'vendor', 'src');
    symlinkSync(src, link, 'dir');
    const css = cssForAlias(link, join(root, 'app'));
    expect(css).not.toContain('u-line-clamp-3');
    expect(css).toContain('u-icon-sm');
  });

  it.each([
    ['@pithyjs/ui-kit/registry/docs', 'docs.ts'],
    ['@pithyjs/ui-kit/registry', 'index.ts'],
  ])('skips it when the only alias is the file %s', (find, file) => {
    // The resolver's last pass normalizes a file replacement to its PARENT,
    // so both of these resolve to the registry directory itself. Appending
    // `registry/` to that names `registry/registry/` and the walk reads the
    // real docs.
    const { root, src, app } = fakeUiKit('pithy-ui');
    const css = cssForAliases(
      [{ find, replacement: join(src, 'registry', file) }],
      app
    );
    expect(css).not.toContain('u-line-clamp-3');
    expect(css).toContain('u-icon-lg');
  });

  it.each([
    ['@pithyjs/ui-kit/registry/docs', 'docs.ts'],
    ['@pithyjs/ui-kit/registry', 'index.ts'],
  ])('skips it for a symlinked file alias %s, both spellings', (find, file) => {
    // The alias stays the link, so the walk needs that spelling; Vite hands
    // `transform` the real path, so the set needs both.
    const { root, src, app } = fakeUiKit('pkg');
    mkdirSync(join(root, 'vendor'), { recursive: true });
    const link = join(root, 'vendor', 'src');
    symlinkSync(src, link, 'dir');
    const css = cssForAliases(
      [{ find, replacement: join(link, 'registry', file) }],
      app,
      join(src, 'registry', 'docs.ts')
    );
    expect(css).not.toContain('u-line-clamp-3');
    expect(css).toContain('u-icon-lg');
  });

  it('excludes only the aliased module when its parent is not the registry', () => {
    // A registry alias names one MODULE. Its parent directory is whatever the
    // app chose, and a real component may sit beside it — excluding the whole
    // parent dropped that component's genuine utility map.
    const { root, app } = fakeUiKit('pkg');
    const dir = flatTree(root, 'shared', 'catalog.ts');
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry/docs',
          replacement: join(dir, 'catalog.ts'),
        },
      ],
      app
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-font-bold');
    expect(css).toContain('u-icon-lg');
  });

  it('excludes a registry override aliased beside an exact package alias', () => {
    // Vite honours both: the specific override wins for the docs module while
    // the package alias supplies everything else. The preferred SCAN root is
    // the package one, so the exclusions cannot be derived from it alone.
    const { root, src, app } = fakeUiKit('primary');
    const other = join(root, 'metadata', 'src', 'registry');
    mkdirSync(other, { recursive: true });
    writeFileSync(
      join(other, 'docs.ts'),
      `export const D = { x: ["has u-line-clamp-3 class"] };\n`
    );
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry/docs',
          replacement: join(other, 'docs.ts'),
        },
        { find: '@pithyjs/ui-kit', replacement: src },
      ],
      app,
      join(other, 'docs.ts')
    );
    expect(css).not.toContain('u-line-clamp-3');
    expect(css).toContain('u-icon-sm');
    expect(css).toContain('u-icon-lg');
  });

  it('skips the registry of a RegExp-aliased package root', () => {
    // An expression that matches the package NAME only. No registry
    // specifier resolves through it, and the directory is named nothing like
    // ui-kit, so the root's own `registry/` subtree is the only thing that
    // can exclude the docs here.
    const { root } = fakeUiKit('pithy-ui');
    const css = cssForAliases(
      [
        {
          find: /^@pithyjs\/ui-kit$/,
          replacement: join(root, 'pithy-ui', 'src'),
        },
      ],
      join(root, 'app')
    );
    expect(css).not.toContain('u-line-clamp-3');
    expect(css).toContain('u-icon-sm');
  });

  it('keeps a flat registry.ts a FILE exclusion, not its parent', () => {
    // `<x>/registry.ts` ends in `/registry`, but that is the file's BASENAME.
    // Reading it as a registry directory excluded the whole parent and
    // dropped a real component's utility map.
    const { root, app } = fakeUiKit('pkg');
    const dir = flatTree(root, 'shared', 'registry.ts');
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry',
          replacement: join(dir, 'registry.ts'),
        },
      ],
      app
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-font-bold');
    expect(css).toContain('u-icon-lg');
  });

  it('claims nothing from a flat barrel beside a real registry directory', () => {
    // The barrel says the registry is a FILE. A directory of the same name
    // next to it belongs to the app, and holds a real component here.
    const { root, app } = fakeUiKit('pkg');
    const dir = flatTree(root, 'shared', 'registry.ts');
    const inner = join(dir, 'registry');
    mkdirSync(inner, { recursive: true });
    writeFileSync(
      join(inner, 'Thing.ts'),
      `const S = { s: 'u-bg-surface' };\n`
    );
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry',
          replacement: join(dir, 'registry.ts'),
        },
      ],
      app
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-bg-surface');
    expect(css).toContain('u-font-bold');
    expect(css).toContain('u-icon-lg');
  });

  it('claims no registry subtree from a module-parent scan fallback', () => {
    // The walk root here is only the aliased module's PARENT. That it happens
    // to contain a `registry/` directory says nothing — a real component
    // lives in it, in this layout.
    const { root, app } = fakeUiKit('pkg');
    const dir = flatTree(root, 'shared', 'catalog.ts');
    const inner = join(dir, 'registry');
    mkdirSync(inner, { recursive: true });
    // A utility of its OWN: `flatTree`'s sibling also emits `u-font-bold`
    // from the scanned parent, which would satisfy the assertion either way.
    writeFileSync(
      join(inner, 'Thing.ts'),
      `const S = { s: 'u-bg-surface' };\n`
    );
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry/docs',
          replacement: join(dir, 'catalog.ts'),
        },
      ],
      app,
      join(inner, 'Thing.ts'),
      `const S = { s: 'u-bg-surface' };`
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-bg-surface');
    expect(css).toContain('u-icon-lg');
  });

  it('follows an individual FILE symlink, not just its directory', () => {
    // Taking the realpath of the parent directory does not resolve a link on
    // the file itself, so Vite's real transform id was never excluded.
    const { root, app } = fakeUiKit('pkg');
    const dir = flatTree(root, 'shared', 'catalog.ts');
    const linkDir = join(root, 'links', 'src', 'registry');
    mkdirSync(linkDir, { recursive: true });
    const link = join(linkDir, 'docs.ts');
    symlinkSync(join(dir, 'catalog.ts'), link, 'file');
    const css = cssForAliases(
      [{ find: '@pithyjs/ui-kit/registry/docs', replacement: link }],
      app,
      join(dir, 'catalog.ts'),
      FLAT_PROSE
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-icon-lg');
  });

  it('reads a RegExp alias that names a registry module', () => {
    // The root resolver tests the bare package name, which this expression
    // does not match, so the module was excluded by nothing at all.
    const { root, app } = fakeUiKit('pkg');
    const dir = flatTree(root, 'metadata', 'catalog.ts');
    const find = /^@pithyjs\/ui-kit\/registry\/docs$/;
    const css = cssForAliases(
      [{ find, replacement: join(dir, 'catalog.ts') }],
      app,
      join(dir, 'catalog.ts'),
      FLAT_PROSE
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-icon-lg');
    // The alias object is Vite's own; a /g or /y expression whose lastIndex
    // we advanced would stop resolving for the rest of the build.
    expect(find.lastIndex).toBe(0);
  });

  it.each([
    ['without an extension', 'catalog'],
    ['spelled .js for a .ts module', 'catalog.js'],
  ])('resolves a registry alias target %s', (_label, spelling) => {
    // An alias replacement is a substitution, not a resolved module id. Vite
    // appends its extensions and maps a JS spelling back to the TS source,
    // and hands `transform` the file it found; requiring the literal
    // replacement to exist excluded neither spelling.
    const { root, app } = fakeUiKit('pkg');
    const dir = flatTree(root, 'metadata', 'catalog.ts');
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry/docs',
          replacement: join(dir, spelling),
        },
        { find: '@pithyjs/ui-kit', replacement: dir },
      ],
      app,
      join(dir, 'catalog.ts'),
      FLAT_PROSE
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-font-bold');
    expect(css).toContain('u-icon-lg');
  });

  it('prefers a same-named module file over the directory beside it', () => {
    // Vite tries every file spelling before a directory's entry point, so
    // `catalog` loads `catalog.ts`. Taking the directory first excluded the
    // real component in it and left the docs module scanned.
    const { app } = fakeUiKit('pkg');
    const src = join(app, 'src');
    writeFileSync(join(src, 'catalog.ts'), `${FLAT_PROSE}\n`);
    mkdirSync(join(src, 'catalog'), { recursive: true });
    writeFileSync(
      join(src, 'catalog', 'Widget.ts'),
      `const S = { s: 'u-bg-surface' };\n`
    );
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry/docs',
          replacement: join(src, 'catalog'),
        },
      ],
      app
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-bg-surface');
    expect(css).toContain('u-icon-lg');
  });

  it.each([
    ['the walk', undefined],
    ['transform', 'Widget.ts'],
  ])(
    'keeps a real sibling of a directory alias entry module, in %s',
    (_label, transformFile) => {
      // Vite loads `shared/index.ts` for this alias, the same module an
      // explicit `index.ts` alias names. Excluding the whole directory
      // dropped the real component beside it.
      const { app } = fakeUiKit('pkg');
      const dir = join(app, 'src', 'shared');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'index.ts'), `${FLAT_PROSE}\n`);
      const widget = `const S = { s: 'u-bg-surface' };`;
      writeFileSync(join(dir, 'Widget.ts'), `${widget}\n`);
      const css = cssForAliases(
        [{ find: '@pithyjs/ui-kit/registry/docs', replacement: dir }],
        app,
        transformFile && join(dir, transformFile),
        widget
      );
      expect(css).not.toContain('u-tracking-wide');
      expect(css).toContain('u-bg-surface');
      expect(css).toContain('u-icon-lg');
    }
  );

  it.each([
    ['the walk', undefined],
    ['transform', 'index.ts'],
  ])(
    "follows a directory's package entry before its index, in %s",
    (_label, transformFile) => {
      // Vite reads the manifest's entry before it considers `index`, so this
      // alias loads `catalog.ts`. Taking `index.ts` excluded the real
      // component and left the docs scanned.
      const { app } = fakeUiKit('pkg');
      const dir = join(app, 'src', 'shared');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({ module: './catalog.ts', main: './catalog.ts' })
      );
      writeFileSync(join(dir, 'catalog.ts'), `${FLAT_PROSE}\n`);
      const component = `const S = { s: 'u-bg-surface' };`;
      writeFileSync(join(dir, 'index.ts'), `${component}\n`);
      const css = cssForAliases(
        [{ find: '@pithyjs/ui-kit/registry/docs', replacement: dir }],
        app,
        transformFile && join(dir, transformFile),
        component
      );
      expect(css).not.toContain('u-tracking-wide');
      expect(css).toContain('u-bg-surface');
      expect(css).toContain('u-icon-lg');
    }
  );

  /** A package directory: docs in `catalog.ts`, a real component as `index.ts`. */
  function packageDir(app: string, manifest: string): string {
    const dir = join(app, 'src', 'shared');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), manifest);
    writeFileSync(join(dir, 'catalog.ts'), `${FLAT_PROSE}\n`);
    writeFileSync(join(dir, 'index.ts'), `const S = { s: 'u-bg-surface' };\n`);
    return dir;
  }

  it.each([
    ['a string exports', { exports: './catalog.ts' }, undefined],
    ['a root exports entry', { exports: { '.': './catalog.ts' } }, undefined],
    ['a browser entry', { browser: './catalog.ts' }, undefined],
    ['a lone main', { main: './catalog.ts' }, undefined],
    [
      'main past an empty module',
      { module: '', main: './catalog.ts' },
      undefined,
    ],
    [
      'the configured main fields',
      { browser: './other.ts', module: './catalog.ts' },
      ['module'],
    ],
  ])('reads %s as the package entry', (_label, manifest, mainFields) => {
    const { app } = fakeUiKit('pkg');
    const dir = packageDir(app, JSON.stringify(manifest));
    const css = cssForAliases(
      [{ find: '@pithyjs/ui-kit/registry/docs', replacement: dir }],
      app,
      undefined,
      undefined,
      { mainFields }
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-bg-surface');
  });

  it.each([
    [
      'a conditional exports map',
      JSON.stringify({ exports: { import: './catalog.ts' } }),
    ],
    [
      'a browser entry beside a different module entry',
      JSON.stringify({ browser: './index.ts', module: './catalog.ts' }),
    ],
    ['an unreadable manifest', '{'],
  ])('guesses no module for %s', (_label, manifest) => {
    // Which module Vite loads here is not evaluated, so `index` must not be
    // assumed: excluding it would drop the real component.
    const { app } = fakeUiKit('pkg');
    const dir = packageDir(app, manifest);
    const css = cssForAliases(
      [{ find: '@pithyjs/ui-kit/registry/docs', replacement: dir }],
      app
    );
    expect(css).toContain('u-bg-surface');
    expect(css).toContain('u-icon-lg');
  });

  it.each([
    ['an empty main', { type: 'module', main: '' }],
    ['a main naming the directory itself', { main: '.' }],
  ])('falls back to index for %s, without recursing', (_label, manifest) => {
    // Vite treats an empty entry as absent, and resolves any entry with the
    // manifest skipped. Re-reading it resolved the same directory until the
    // stack overflowed in buildStart.
    const { app } = fakeUiKit('pkg');
    const dir = join(app, 'src', 'shared');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
    writeFileSync(join(dir, 'index.ts'), `${FLAT_PROSE}\n`);
    writeFileSync(join(dir, 'Widget.ts'), `const S = { s: 'u-bg-surface' };\n`);
    const css = cssForAliases(
      [{ find: '@pithyjs/ui-kit/registry/docs', replacement: dir }],
      app
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-bg-surface');
    expect(css).toContain('u-icon-lg');
  });

  it('claims a registry directory reached through its index entry', () => {
    // An override directory that MIRRORS `/registry` is the generated
    // registry, so its siblings are generated too. The exact package alias
    // wins the scan root, so only the override can claim this tree.
    const { root, src, app } = fakeUiKit('primary');
    const other = join(root, 'metadata', 'src', 'registry');
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'index.ts'), `export * from './examples';\n`);
    writeFileSync(join(other, 'examples.ts'), `${FLAT_PROSE}\n`);
    const css = cssForAliases(
      [
        { find: '@pithyjs/ui-kit/registry', replacement: other },
        { find: '@pithyjs/ui-kit', replacement: src },
      ],
      app,
      join(other, 'examples.ts'),
      FLAT_PROSE
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-icon-sm');
    expect(css).toContain('u-icon-lg');
  });

  it('tries the configured resolve.extensions, in their order', () => {
    // With `['.ts', '.js']` Vite loads `catalog.ts`; Vite's DEFAULT order
    // tries `.js` first and picked the real component instead.
    const { app } = fakeUiKit('pkg');
    const src = join(app, 'src');
    writeFileSync(join(src, 'catalog.ts'), `${FLAT_PROSE}\n`);
    writeFileSync(
      join(src, 'catalog.js'),
      `const S = { s: 'u-bg-surface' };\n`
    );
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry/docs',
          replacement: join(src, 'catalog'),
        },
      ],
      app,
      undefined,
      undefined,
      { extensions: ['.ts', '.js'], include: ['src/**/*.ts', 'src/**/*.js'] }
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-bg-surface');
    expect(css).toContain('u-icon-lg');
  });

  it('claims no registry directory from a resolved extensionless module', () => {
    // The exclusion directory is derived from the RESOLVED file, not from the
    // alias target: stripping `.generated` off the target made it mirror
    // `/registry/docs`, and the whole `registry/` directory went with it.
    const { app } = fakeUiKit('pkg');
    const dir = join(app, 'src', 'registry');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'docs.generated.ts'), `${FLAT_PROSE}\n`);
    writeFileSync(join(dir, 'Thing.ts'), `const S = { s: 'u-bg-surface' };\n`);
    const css = cssForAliases(
      [
        {
          find: '@pithyjs/ui-kit/registry/docs',
          replacement: join(dir, 'docs.generated'),
        },
      ],
      app,
      join(dir, 'docs.generated.ts'),
      FLAT_PROSE
    );
    expect(css).not.toContain('u-tracking-wide');
    expect(css).toContain('u-bg-surface');
    expect(css).toContain('u-icon-lg');
  });

  it('skips it when `transform` sees the real path behind that symlink', () => {
    // Vite resolves the module to its real path while the alias stays the
    // link, so the directory set has to carry both spellings.
    const { root, src } = fakeUiKit('pkg');
    mkdirSync(join(root, 'vendor'), { recursive: true });
    const link = join(root, 'vendor', 'src');
    symlinkSync(src, link, 'dir');
    const css = cssForAlias(
      link,
      join(root, 'app'),
      join(src, 'registry', 'docs.ts')
    );
    expect(css).not.toContain('u-line-clamp-3');
  });
});

describe('design system utility scan: ui-kit registry', () => {
  it('reads utility names from component source', () => {
    // The control. Without it the assertion below could pass because the
    // scanner never emits `.u-icon-sm` from any input.
    const css = cssAfterTransform(
      '/repo/packages/ui-kit/src/atoms/content/icon/Icon.ts',
      `const SIZES = { sm: 'u-icon-sm', md: 'u-icon-md' };`
    );
    expect(css).toContain('.u-icon-sm');
  });

  it('does not read them from the generated registry projection', () => {
    const css = cssAfterTransform(
      '/repo/packages/ui-kit/src/registry/docs.ts',
      ASSERTION_PROSE
    );
    expect(css).not.toContain('.u-icon-sm');
    expect(css).not.toContain('.u-line-clamp-3');
  });

  it('skips the published build of it too', () => {
    // An npm consumer resolves `dist/registry/docs.js`. The default `include`
    // is `src/**/*.ts`, which would miss that path for an unrelated reason, so
    // this widens `include` until only the registry rule can exclude it —
    // otherwise the assertion would hold with the rule deleted.
    const dist = '/repo/packages/ui-kit/dist/registry/docs.js';
    const opts = { include: ['**/*.js'] };
    expect(
      cssAfterTransform(
        '/repo/packages/ui-kit/dist/atoms/Icon.js',
        `const S = 'u-icon-sm';`,
        opts
      )
    ).toContain('.u-icon-sm');
    expect(cssAfterTransform(dist, ASSERTION_PROSE, opts)).not.toContain(
      '.u-icon-sm'
    );
  });
});
