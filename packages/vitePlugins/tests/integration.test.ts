import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build, type InlineConfig } from 'vite';
import path from 'path';
import fs from 'fs';
import os from 'os';
import {
  designSystemPlugin,
  peelSubpath,
} from '../src/designSystemPlugin/plugin';
import {
  VIRTUAL_MODULE_ID,
  RESOLVED_VIRTUAL_MODULE_ID,
} from '../src/designSystemPlugin/types';

// ── Test Helpers ───────────────────────────────────────────────────────

const SRC = '/project/src/pages';
const srcPath = (name: string) => `${SRC}/${name}`;

/** Simulate the full plugin lifecycle: configResolved → buildStart → transforms → load */
function createPluginHarness(
  opts: Parameters<typeof designSystemPlugin>[0] = {}
) {
  const plugin = designSystemPlugin({ jit: true, ...opts });

  const call = <T>(hookName: keyof typeof plugin, ...args: any[]): T | null => {
    const hook = plugin[hookName];
    const handler = typeof hook === 'function' ? hook : (hook as any)?.handler;
    return handler?.call({} as any, ...args) ?? null;
  };

  // Initialize
  call('configResolved', { command: 'build', root: '/project' } as any);
  call('buildStart', {} as any);

  return {
    plugin,
    transform(code: string, id: string) {
      return call<null>('transform', code, id, {} as any);
    },
    load(): string {
      return call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {} as any)!;
    },
    buildStart() {
      call('buildStart', {} as any);
    },
  };
}

// ── Vite Build Fixtures ────────────────────────────────────────────────

const FIXTURE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-ds-'));

/**
 * Stand-in for `@pithyjs/ui-kit`, aliased by {@link baseViteConfig}.
 *
 * A fixture under the OS temp directory has no `node_modules` tree, which the
 * channel-var scan correctly treats as "cannot rule this package in or out"
 * and which would degrade the gate in every build here. The stub says what
 * these fixtures mean: ui-kit is present and reads no channel variable.
 */
const UI_KIT_STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-uks-'));
fs.writeFileSync(
  path.join(UI_KIT_STUB_DIR, 'stub.scss'),
  '.stub{color:var(--color-primary)}',
  'utf-8'
);

function fixtureFile(name: string, content: string) {
  const filePath = path.join(FIXTURE_DIR, 'src', name);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf-8');
  return filePath;
}

function baseViteConfig(
  pluginOpts: Parameters<typeof designSystemPlugin>[0] = {}
): InlineConfig {
  return {
    root: FIXTURE_DIR,
    logLevel: 'silent',
    plugins: [designSystemPlugin({ jit: true, ...pluginOpts })],
    build: {
      write: false,
      rollupOptions: {
        // Use a subdirectory so src/**/*.ts matches
        input: path.join(FIXTURE_DIR, 'src', 'app', 'entry.ts'),
      },
    },
    resolve: {
      alias: {
        '@pithyjs/design-system': path.resolve(
          __dirname,
          '../../design-system/src'
        ),
        '@pithyjs/ui-kit': UI_KIT_STUB_DIR,
      },
    },
  };
}

function getCSSFromBuild(result: any): string {
  const output = Array.isArray(result) ? result[0] : result;
  const chunks = 'output' in output ? output.output : [];
  const cssAsset = chunks.find(
    (c: any) => c.type === 'asset' && c.fileName.endsWith('.css')
  );
  if (!cssAsset || cssAsset.type !== 'asset') return '';
  return typeof cssAsset.source === 'string'
    ? cssAsset.source
    : new TextDecoder().decode(cssAsset.source);
}

// ── Setup / Teardown ───────────────────────────────────────────────────

beforeAll(() => {
  fs.mkdirSync(path.join(FIXTURE_DIR, 'src', 'app'), { recursive: true });
});

afterAll(() => {
  fs.rmSync(FIXTURE_DIR, { recursive: true, force: true });
  fs.rmSync(UI_KIT_STUB_DIR, { recursive: true, force: true });
});

// ═══════════════════════════════════════════════════════════════════════
// Plugin Interface
// ═══════════════════════════════════════════════════════════════════════

describe('plugin interface', () => {
  it('creates a plugin with the correct name', () => {
    const plugin = designSystemPlugin();
    expect(plugin.name).toBe('pithy-design-system');
  });

  it('resolves the virtual module ID', () => {
    const { plugin } = createPluginHarness();
    const resolveId =
      typeof plugin.resolveId === 'function'
        ? plugin.resolveId
        : (plugin.resolveId as any)?.handler;
    expect(resolveId?.call({} as any, VIRTUAL_MODULE_ID, '', {} as any)).toBe(
      RESOLVED_VIRTUAL_MODULE_ID
    );
  });

  it('returns null for unrelated module IDs', () => {
    const { plugin } = createPluginHarness();
    const resolveId =
      typeof plugin.resolveId === 'function'
        ? plugin.resolveId
        : (plugin.resolveId as any)?.handler;
    expect(resolveId?.call({} as any, './App.ts', '', {} as any)).toBeNull();
  });

  it('returns null for unrelated load calls', () => {
    const { plugin } = createPluginHarness();
    const load =
      typeof plugin.load === 'function'
        ? plugin.load
        : (plugin.load as any)?.handler;
    expect(load?.call({} as any, './App.ts', {} as any)).toBeNull();
  });

  it('has all required hooks', () => {
    const plugin = designSystemPlugin();
    expect(plugin.configResolved).toBeDefined();
    expect(plugin.resolveId).toBeDefined();
    expect(plugin.load).toBeDefined();
    expect(plugin.transform).toBeDefined();
    expect(plugin.configureServer).toBeDefined();
    expect(plugin.buildStart).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════════════════════
// File Matching
// ═══════════════════════════════════════════════════════════════════════

describe('file matching', () => {
  it('processes .ts files in src/ subdirectories', () => {
    const h = createPluginHarness();
    // transform returns null (doesn't modify code) but extracts utilities
    expect(h.transform('class="u-bg-primary"', srcPath('App.ts'))).toBeNull();

    const css = h.load();
    expect(css).toContain('.u-bg-primary');
  });

  it('processes top-level src/ files (src/main.ts)', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary"', '/project/src/main.ts');

    const css = h.load();
    expect(css).toContain('.u-bg-primary');
  });

  it('excludes test files', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary"', srcPath('App.test.ts'));

    const css = h.load();
    expect(css).toContain('0 matched');
  });

  it('excludes node_modules', () => {
    const h = createPluginHarness();
    h.transform(
      'class="u-bg-primary"',
      '/project/node_modules/pkg/src/pages/index.ts'
    );

    const css = h.load();
    expect(css).toContain('0 matched');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// CSS Generation Pipeline
// ═══════════════════════════════════════════════════════════════════════

describe('CSS generation pipeline', () => {
  it('generates CSS only for utilities found in source files', () => {
    const h = createPluginHarness();
    h.transform(
      'const cls = "u-bg-primary u-p-md u-font-bold";',
      srcPath('App.ts')
    );

    const css = h.load();
    expect(css).toContain('.u-bg-primary');
    expect(css).toContain('background-color: var(--color-primary)');
    expect(css).toContain('.u-p-md');
    expect(css).toContain('padding: var(--space-md)');
    expect(css).toContain('.u-font-bold');
    // Should NOT contain utilities not in the source
    expect(css).not.toContain('.u-bg-secondary {');
    expect(css).not.toContain('.u-p-lg {');
  });

  it('includes safelist utilities even without source matches', () => {
    const h = createPluginHarness({
      safelist: ['u-bg-success', 'u-text-danger'],
    });

    const css = h.load();
    expect(css).toContain('u-bg-success');
    expect(css).toContain('u-text-danger');
  });

  it('expands regex safelist patterns against all known utilities', () => {
    const h = createPluginHarness({
      safelist: [/^u-bg-primary$/, /^u-p-(sm|md|lg)$/],
    });

    const css = h.load();
    expect(css).toContain('.u-bg-primary');
    expect(css).toContain('.u-p-sm');
    expect(css).toContain('.u-p-md');
    expect(css).toContain('.u-p-lg');
    // Should not include non-matching utilities
    expect(css).not.toContain('.u-p-xl {');
  });

  it('handles prefix variant utilities', () => {
    const h = createPluginHarness();
    h.transform(
      'class="hover:u-bg-primary dark:u-text-surface"',
      srcPath('Page.ts')
    );

    const css = h.load();
    expect(css).toContain('hover\\:u-bg-primary');
    expect(css).toContain(':hover:not(:disabled)');
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toContain('dark\\:u-text-surface');
  });

  it('handles design-system convention variant utilities', () => {
    const h = createPluginHarness();
    h.transform(
      'class="u-hover:bg-secondary u-active:bg-tertiary"',
      srcPath('Btn.ts')
    );

    const css = h.load();
    expect(css).toContain('u-hover\\:bg-secondary');
    expect(css).toContain('u-active\\:bg-tertiary');
  });

  it('groups CSS output by category in deterministic order', () => {
    const h = createPluginHarness();
    h.transform(
      `const cls = "u-bg-primary u-p-md u-border-divider u-font-bold u-flex u-focus-ring u-radius-md u-shadow-md u-motion-fast u-icon-md";`,
      srcPath('All.ts')
    );

    const css = h.load();
    const categories = [
      'colors',
      'spacing',
      'borders',
      'typography',
      'layout',
      'a11y',
      'radius',
      'shadows',
      'motion',
      'iconography',
    ];

    const indices = categories.map(c => css.indexOf(`/* --- ${c} ---`));
    // All categories present
    for (const idx of indices) expect(idx).toBeGreaterThan(-1);
    // Strictly ascending order
    for (let i = 1; i < indices.length; i++) {
      expect(indices[i]).toBeGreaterThan(indices[i - 1]);
    }
  });

  it('generates header comment with stats', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary u-p-md"', srcPath('App.ts'));

    const css = h.load();
    expect(css).toContain('Pithy Design System - Generated Utilities');
    expect(css).toContain('2 matched, 0 unknown out of 2 total');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Multi-File Tracking
// ═══════════════════════════════════════════════════════════════════════

describe('multi-file tracking', () => {
  it('collects utilities across multiple files', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary"', srcPath('Header.ts'));
    h.transform('class="u-p-md"', srcPath('Footer.ts'));
    h.transform('class="u-font-bold"', srcPath('Content.ts'));

    const css = h.load();
    expect(css).toContain('.u-bg-primary');
    expect(css).toContain('.u-p-md');
    expect(css).toContain('.u-font-bold');
  });

  it('deduplicates utilities across files', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary u-p-md"', srcPath('A.ts'));
    h.transform('class="u-bg-primary u-font-bold"', srcPath('B.ts'));

    const css = h.load();
    // u-bg-primary should appear only once in selector form
    const matches = css.match(/\.u-bg-primary\s*\{/g);
    expect(matches?.length).toBe(1);
    expect(css).toContain('3 matched, 0 unknown out of 3 total');
  });

  it('updates when file content changes', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary"', srcPath('App.ts'));

    let css = h.load();
    expect(css).toContain('.u-bg-primary');
    expect(css).not.toContain('.u-p-lg');

    // File updated — new utility, old one removed
    h.transform('class="u-p-lg"', srcPath('App.ts'));

    css = h.load();
    expect(css).toContain('.u-p-lg');
    expect(css).not.toContain('.u-bg-primary');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Caching
// ═══════════════════════════════════════════════════════════════════════

describe('caching', () => {
  it('returns cached CSS when no changes occur', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary u-p-md"', srcPath('App.ts'));

    const css1 = h.load();
    const css2 = h.load();
    // Exact same reference — cached
    expect(css1).toBe(css2);
  });

  it('invalidates cache when utilities change', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary"', srcPath('App.ts'));
    const css1 = h.load();

    h.transform('class="u-bg-primary u-p-lg"', srcPath('App.ts'));
    const css2 = h.load();

    expect(css1).not.toBe(css2);
    expect(css2).toContain('.u-p-lg');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Build Lifecycle
// ═══════════════════════════════════════════════════════════════════════

describe('buildStart lifecycle', () => {
  it('clears collector state on buildStart', () => {
    const h = createPluginHarness();
    h.transform('class="u-bg-primary u-p-md"', srcPath('App.ts'));

    // Simulate new build
    h.buildStart();

    const css = h.load();
    expect(css).toContain('0 matched, 0 unknown out of 0 total');
    expect(css).not.toContain('.u-bg-primary');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// ui-kit alias scanning
// ═══════════════════════════════════════════════════════════════════════

describe('ui-kit alias scanning', () => {
  const uiKitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-uikit-'));

  /** Harness that passes @pithyjs/ui-kit alias in the resolved config */
  function createAliasHarness(
    opts: Parameters<typeof designSystemPlugin>[0] = {},
    alias: Array<{ find: string; replacement: string }> = [
      { find: '@pithyjs/ui-kit', replacement: uiKitDir },
    ]
  ) {
    const plugin = designSystemPlugin({ jit: true, ...opts });

    const call = <T>(
      hookName: keyof typeof plugin,
      ...args: any[]
    ): T | null => {
      const hook = plugin[hookName];
      const handler =
        typeof hook === 'function' ? hook : (hook as any)?.handler;
      return handler?.call({} as any, ...args) ?? null;
    };

    call('configResolved', {
      command: 'build',
      root: FIXTURE_DIR,
      resolve: { alias },
    } as any);

    call('buildStart', {} as any);

    return {
      plugin,
      load(): string {
        return call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {} as any)!;
      },
    };
  }

  afterAll(() => {
    fs.rmSync(uiKitDir, { recursive: true, force: true });
  });

  // An app may alias only SUBPATHS of ui-kit and declare no exact alias.
  // `aliasReplacement` in channelVars.ts has peeled the subpath back to the
  // package root since the channel gate landed; this resolver did not, so such
  // an app resolved nowhere, skipped the ui-kit walk entirely, and lost its
  // dynamically-built `u-*` utilities in JIT mode. This path is NOT behind
  // `gateChannelVars` — `scanSourceFiles` runs unconditionally.
  it('picks up utilities from a SUBPATH-only ui-kit alias', () => {
    const srcDir = path.join(uiKitDir, 'src', 'subpath-probe');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'tokens.ts'),
      `export const P = { lg: "u-p-lg" };`,
      'utf-8'
    );

    // Must EXIST: the peel happens before the `statSync`, so without this the
    // test passes whether or not the directory case works.
    const stylesDir = path.join(uiKitDir, 'styles');
    fs.mkdirSync(stylesDir, { recursive: true });

    const css = createAliasHarness({}, [
      // No exact alias — only a subpath, pointing at a DIRECTORY inside it.
      { find: '@pithyjs/ui-kit/styles', replacement: stylesDir },
    ]).load();

    expect(css).toContain('u-p-lg');
  });

  // When the replacement points at a FILE the package root cannot be derived,
  // so it falls back to that file's directory — partial coverage, not none.
  // This deliberately DIFFERS from `aliasReplacement`, which gives up: the
  // channel gate reads "scanned, found nothing" as proof a variable is unread,
  // so a narrowed scan drops declarations there. The collector draws no such
  // inference, so fewer-than-the-root beats nothing.
  it('falls back to the aliased directory when the root cannot be derived', () => {
    // Under `src/`, because the default `include` is `src/**/*.ts`.
    const stylesDir = path.join(uiKitDir, 'src', 'styles');
    fs.mkdirSync(stylesDir, { recursive: true });
    fs.writeFileSync(
      path.join(stylesDir, 'inside.ts'),
      `export const M = { x: "u-gap-sm" };`,
      'utf-8'
    );
    // The alias target must exist — `normalizeToDir` stats it.
    fs.writeFileSync(
      path.join(stylesDir, 'index.scss'),
      '.x{color:red}',
      'utf-8'
    );

    // The negative marker is written HERE, and BEFORE the scan: `uiKitDir` is
    // built once per describe with no `beforeEach`, so borrowing a sibling's
    // fixture made this control vacuous under `-t`/`.only`/shuffle — and
    // writing it after `load()` would make it vacuous outright.
    const outsideDir = path.join(uiKitDir, 'src', 'outside-subpath');
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(
      path.join(outsideDir, 'tokens.ts'),
      `export const O = { lg: "u-mt-lg" };`,
      'utf-8'
    );

    const css = createAliasHarness({}, [
      {
        find: '@pithyjs/ui-kit/styles',
        replacement: path.join(stylesDir, 'index.scss'),
      },
    ]).load();

    // Harvested from inside the aliased directory…
    expect(css).toContain('u-gap-sm');
    // …but not from the package root above it, which was never derivable.
    expect(css).not.toContain('u-mt-lg');
  });

  it('resolves the same regardless of alias key order', () => {
    // The pair design-system's own order test uses. Pass 1 must claim the
    // package root before the unpeelable subpath fallback can narrow the walk.
    const rootMarker = path.join(uiKitDir, 'src', 'order-probe');
    fs.mkdirSync(rootMarker, { recursive: true });
    fs.writeFileSync(
      path.join(rootMarker, 'tokens.ts'),
      `export const R = { sm: "u-px-sm" };`,
      'utf-8'
    );
    const stylesDir = path.join(uiKitDir, 'src', 'order-styles');
    fs.mkdirSync(stylesDir, { recursive: true });
    fs.writeFileSync(path.join(stylesDir, 'index.scss'), '.x{}', 'utf-8');

    const exact = {
      find: '@pithyjs/ui-kit',
      replacement: path.join(uiKitDir, 'src'),
    };
    const styles = {
      find: '@pithyjs/ui-kit/order-styles',
      replacement: path.join(stylesDir, 'index.scss'),
    };

    const exactFirst = createAliasHarness({}, [exact, styles]).load();
    const stylesFirst = createAliasHarness({}, [styles, exact]).load();

    expect(exactFirst).toContain('u-px-sm');
    // The one that regressed: an unpeelable subpath listed first used to win.
    expect(stylesFirst).toContain('u-px-sm');
  });

  it('does not let a FILE subpath alias shadow a later exact alias', () => {
    // `packages/doctor/vitest.config.ts`'s real shape: a subpath aliased to a
    // file, listed before the exact alias.
    const marker = path.join(uiKitDir, 'src', 'registry-probe');
    fs.mkdirSync(marker, { recursive: true });
    fs.writeFileSync(
      path.join(marker, 'tokens.ts'),
      `export const G = { md: "u-mx-md" };`,
      'utf-8'
    );
    const reg = path.join(uiKitDir, 'src', 'registry');
    fs.mkdirSync(reg, { recursive: true });
    fs.writeFileSync(path.join(reg, 'index.ts'), 'export {};', 'utf-8');

    const css = createAliasHarness({}, [
      {
        find: '@pithyjs/ui-kit/registry',
        replacement: path.join(reg, 'index.ts'),
      },
      { find: '@pithyjs/ui-kit', replacement: path.join(uiKitDir, 'src') },
    ]).load();

    expect(css).toContain('u-mx-md');
  });

  it('does not let a PEELABLE subpath shadow a later exact alias', () => {
    // Both existing order tests use UNPEELABLE (file) subpaths, which go to
    // pass 2. A peelable one DERIVES a root, and a derived root can exist
    // without being ui-kit — so it needs its own pass below the forms that
    // name the package. Here the peel lands in another package entirely.
    const marker = path.join(uiKitDir, 'src', 'peel-order-probe');
    fs.mkdirSync(marker, { recursive: true });
    fs.writeFileSync(
      path.join(marker, 'tokens.ts'),
      `export const Q = { sm: "u-py-sm" };`,
      'utf-8'
    );
    // mkdtemp, not a fixed name: a constant path under os.tmpdir() collides
    // between concurrent runs (CI shards, two worktrees).
    const otherRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-other-'));
    const other = path.join(otherRoot, 'src', 'icons');
    fs.mkdirSync(other, { recursive: true });

    const css = createAliasHarness({}, [
      { find: '@pithyjs/ui-kit/icons', replacement: other },
      { find: '@pithyjs/ui-kit', replacement: path.join(uiKitDir, 'src') },
    ]).load();

    fs.rmSync(otherRoot, { recursive: true, force: true });
    expect(css).toContain('u-py-sm');
  });

  it('ignores a RELATIVE subpath replacement instead of walking the CWD', () => {
    // `'./styles'` peels to `'.'`, so the plugin walked the process CWD.
    // NO exact alias here: with one, pass 0 wins and the subpath branch never
    // runs, which made an earlier version of this test unable to fail.
    const lines: string[] = [];
    const orig = console.log;
    console.log = (...a: unknown[]) => {
      lines.push(a.join(' '));
    };
    try {
      createAliasHarness({ debug: true }, [
        { find: '@pithyjs/ui-kit/styles', replacement: './styles' },
      ]);
    } finally {
      console.log = orig;
    }

    expect(lines.some(l => l.includes('Also scanning ui-kit source'))).toBe(
      false
    );
  });

  it('does not report a PEELED app-local directory as ui-kit source', () => {
    // The peel branch needs the same in-root guard as the fallback: this one
    // peels to `<root>/src/theme`, which `walk(config.root)` already covers.
    const dir = path.join(FIXTURE_DIR, 'src', 'theme', 'styles');
    fs.mkdirSync(dir, { recursive: true });

    const lines: string[] = [];
    const orig = console.log;
    console.log = (...a: unknown[]) => {
      lines.push(a.join(' '));
    };
    try {
      createAliasHarness({ debug: true }, [
        { find: '@pithyjs/ui-kit/styles', replacement: dir },
      ]);
    } finally {
      console.log = orig;
      fs.rmSync(path.join(FIXTURE_DIR, 'src', 'theme'), {
        recursive: true,
        force: true,
      });
    }

    expect(lines.some(l => l.includes('Also scanning ui-kit source'))).toBe(
      false
    );
  });

  it('does not report an app-local override as ui-kit source', () => {
    // Only a subpath alias, pointing INSIDE the Vite root. `walk(config.root)`
    // already covers that tree, so the CSS cannot tell the difference — the
    // debug line is the observable: without the guard it names an app
    // directory as "ui-kit source".
    const overrides = path.join(FIXTURE_DIR, 'src', 'overrides');
    fs.mkdirSync(overrides, { recursive: true });
    fs.writeFileSync(path.join(overrides, 'theme.scss'), '.x{}', 'utf-8');

    const lines: string[] = [];
    const orig = console.log;
    console.log = (...a: unknown[]) => {
      lines.push(a.join(' '));
    };
    try {
      createAliasHarness({ debug: true }, [
        {
          find: '@pithyjs/ui-kit/styles',
          replacement: path.join(overrides, 'theme.scss'),
        },
      ]);
    } finally {
      console.log = orig;
      fs.rmSync(overrides, { recursive: true, force: true });
    }

    expect(lines.some(l => l.includes('Also scanning ui-kit source'))).toBe(
      false
    );
  });

  it('picks up utility classes from @pithyjs/ui-kit alias directory', () => {
    // Write a file with utility class strings into the fake ui-kit dir
    const srcDir = path.join(uiKitDir, 'src', 'shared');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'utilities.ts'),
      `export const GAP = { xl: "u-gap-xl" };\nexport const DIR = { rev: "u-flex-col-reverse" };`,
      'utf-8'
    );

    const h = createAliasHarness();
    const css = h.load();

    expect(css).toContain('.u-gap-xl');
    expect(css).toContain('.u-flex-col-reverse');
  });

  it('does not fail when @pithyjs/ui-kit alias is absent', () => {
    const plugin = designSystemPlugin({ jit: true });
    const call = <T>(
      hookName: keyof typeof plugin,
      ...args: any[]
    ): T | null => {
      const hook = plugin[hookName];
      const handler =
        typeof hook === 'function' ? hook : (hook as any)?.handler;
      return handler?.call({} as any, ...args) ?? null;
    };

    // Config with no ui-kit alias
    call('configResolved', {
      command: 'build',
      root: FIXTURE_DIR,
      resolve: { alias: [] },
    } as any);

    call('buildStart', {} as any);
    const css = call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {} as any)!;

    // Should still produce valid CSS (just no ui-kit classes)
    expect(css).toBeDefined();
    expect(typeof css).toBe('string');
  });

  it('does not scan non-ui-kit aliases', () => {
    const otherDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-other-'));
    try {
      const otherSrc = path.join(otherDir, 'src');
      fs.mkdirSync(otherSrc, { recursive: true });
      fs.writeFileSync(
        path.join(otherSrc, 'index.ts'),
        `const cls = "u-gap-xl";`,
        'utf-8'
      );

      const plugin = designSystemPlugin({ jit: true });
      const call = <T>(
        hookName: keyof typeof plugin,
        ...args: any[]
      ): T | null => {
        const hook = plugin[hookName];
        const handler =
          typeof hook === 'function' ? hook : (hook as any)?.handler;
        return handler?.call({} as any, ...args) ?? null;
      };

      // Config with only @pithyjs/core alias, NOT ui-kit
      call('configResolved', {
        command: 'build',
        root: FIXTURE_DIR,
        resolve: {
          alias: [{ find: '@pithyjs/core', replacement: otherDir }],
        },
      } as any);

      call('buildStart', {} as any);
      const css = call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {} as any)!;

      // u-gap-xl from @pithyjs/core dir should NOT be picked up
      expect(css).not.toContain('.u-gap-xl');
    } finally {
      fs.rmSync(otherDir, { recursive: true, force: true });
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════
// SSR Support
// ═══════════════════════════════════════════════════════════════════════

describe('SSR support', () => {
  it('resolves virtual module in SSR context', () => {
    const { plugin } = createPluginHarness();
    const resolveId =
      typeof plugin.resolveId === 'function'
        ? plugin.resolveId
        : (plugin.resolveId as any)?.handler;

    const result = resolveId?.call({} as any, VIRTUAL_MODULE_ID, '', {
      ssr: true,
    } as any);
    expect(result).toBe(RESOLVED_VIRTUAL_MODULE_ID);
  });

  it('generates valid CSS string with no DOM dependencies', () => {
    const h = createPluginHarness();
    h.transform(
      'class="u-bg-primary u-p-md u-flex u-radius-md"',
      srcPath('App.ts')
    );

    const css = h.load();

    // Pure CSS string — no browser APIs
    expect(typeof css).toBe('string');
    expect(css.length).toBeGreaterThan(0);
    expect(css).not.toContain('document.');
    expect(css).not.toContain('window.');
    expect(css).not.toContain('import.meta.hot');

    // Contains valid CSS rules
    expect(css).toContain('.u-bg-primary');
    expect(css).toContain('.u-p-md');
    expect(css).toContain('.u-flex');
    expect(css).toContain('.u-radius-md');
  });

  it('produces deterministic CSS across client and SSR instances', () => {
    const client = createPluginHarness();
    const ssr = createPluginHarness();

    const src = 'class="u-bg-primary u-p-md u-font-bold hover:u-bg-secondary"';
    client.transform(src, srcPath('App.ts'));
    ssr.transform(src, srcPath('App.ts'));

    expect(client.load()).toBe(ssr.load());
  });

  it('processes .pithy files for SSR component rendering', () => {
    const h = createPluginHarness({
      include: ['src/**/*.ts', 'src/**/*.pithy'],
    });

    h.transform(
      `<template>
        <div class="u-bg-surface u-p-lg u-radius-lg">
          <h1 class="u-font-heading u-text-xl">Title</h1>
        </div>
      </template>`,
      srcPath('Card.pithy')
    );

    const css = h.load();
    expect(css).toContain('.u-bg-surface');
    expect(css).toContain('.u-p-lg');
    expect(css).toContain('.u-radius-lg');
    expect(css).toContain('.u-font-heading');
  });

  it('produces CSS output in SSR build', async () => {
    fixtureFile(
      'app/entry.ts',
      `
      import 'virtual:pithy-design-system';
      export const classes = 'u-bg-primary u-p-md u-font-bold u-radius-lg';
      `
    );

    const config = baseViteConfig();
    config.build = {
      ...config.build,
      ssr: true,
      rollupOptions: {
        input: path.join(FIXTURE_DIR, 'src', 'app', 'entry.ts'),
      },
    };

    const result = await build(config);

    // SSR build should succeed
    expect(result).toBeDefined();
    const output = Array.isArray(result) ? result[0] : result;
    const chunks = 'output' in output ? output.output : [];
    // SSR produces JS chunks (may be .mjs)
    const jsChunk = chunks.find(
      (c: any) =>
        c.type === 'chunk' &&
        (c.fileName.endsWith('.js') || c.fileName.endsWith('.mjs'))
    );
    expect(jsChunk).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Vite Build Integration
// ═══════════════════════════════════════════════════════════════════════

describe('vite build', () => {
  it('produces CSS output in client build', async () => {
    fixtureFile(
      'app/entry.ts',
      `
      import 'virtual:pithy-design-system';
      const el = document.createElement('div');
      el.className = 'u-bg-primary u-p-md u-flex u-radius-md u-shadow-sm';
      document.body.appendChild(el);
      `
    );

    const result = await build(baseViteConfig());
    expect(result).toBeDefined();

    const css = getCSSFromBuild(result);
    // Vite may minify CSS, so check for token presence
    expect(css).toContain('--color-primary');
    expect(css).toContain('--space-md');
  });

  it('tree-shakes unused utilities from build output', async () => {
    fixtureFile(
      'app/entry.ts',
      `
      import 'virtual:pithy-design-system';
      const el = document.createElement('div');
      el.className = 'u-bg-primary u-p-md';
      document.body.appendChild(el);
      `
    );

    const result = await build(baseViteConfig());
    const css = getCSSFromBuild(result);

    // Used utility classes present. Asserted in selector form (`.u-…`) so a
    // bare mention — inside a token name, a comment, or the static token
    // sheet — cannot satisfy the assertion.
    expect(css).toContain('.u-bg-primary');
    expect(css).toContain('.u-p-md');

    // Unused utility CLASSES absent.
    //
    // This asserts on class selectors, not on `--token` declarations: the
    // plugin now also prepends a static token stylesheet (palette +
    // typography/spacing/radius/borders/shadows/motion/a11y/iconography) so
    // that SSG output paints without JavaScript, and that sheet defines every
    // token regardless of which utilities are used. Token *definitions* are
    // therefore no longer a proxy for utility tree-shaking — the generated
    // rules are. Only the colour channel variants are usage-gated.
    expect(css).not.toContain('.u-shadow-lg');
    expect(css).not.toContain('.u-icon-xl');
    expect(css).not.toContain('.u-motion-slow');
  });

  // The token sheets ship on every page regardless of usage, so nothing above
  // bounds them — the old `not.toContain('--shadow-lg')` assertions did so
  // incidentally, and went away when the static sheet was introduced. Counting
  // declarations rather than bytes: custom properties survive minification
  // unrenamed, so the count is stable across minifier versions.
  //
  // 435 at the time of writing = 287 from designSystemToCss() (typography,
  // spacing, radius, borders, shadows, motion, a11y, iconography) + 148 from
  // themeToCss() across both mode blocks: 71 base tokens plus the three
  // safelisted `-rgb` variants, twice. Every other channel variant is gated on
  // detected `var()` usage (BACKLOG #9, sub-item a).
  it('bounds the always-shipped token sheets', async () => {
    fixtureFile(
      'app/entry.ts',
      `
      import 'virtual:pithy-design-system';
      document.body.className = 'u-p-md';
      `
    );

    // Opt the gate IN: it is off by default now, and this bound is about the
    // GATED sheet. With it off the channel family ships whole and the count is
    // ~426 higher, which is the default's cost and is measured in the
    // channel-var suite rather than here.
    const result = await build(baseViteConfig({ gateChannelVars: true }));
    const css = getCSSFromBuild(result);
    const declarations = (css.match(/--[\w-]+\s*:/g) ?? []).length;

    // A RANGE, not a ceiling. An upper bound alone cannot fail in the
    // direction that is a bug: the channel gate dropping variables it should
    // have kept makes this count go DOWN, so losing the whole `-rgb` family
    // would have made this assertion greener. The floor is what catches that.
    //
    // Both ends move deliberately, with a note on what changed and why.
    expect(declarations).toBeGreaterThanOrEqual(410);
    expect(declarations).toBeLessThanOrEqual(480);
  });

  it('includes safelist utilities in build output', async () => {
    fixtureFile(
      'app/entry.ts',
      `
      import 'virtual:pithy-design-system';
      const el = document.createElement('div');
      el.className = 'u-p-md';
      `
    );

    const result = await build(baseViteConfig({ safelist: ['u-bg-success'] }));
    const css = getCSSFromBuild(result);

    expect(css).toContain('--color-success');
    expect(css).toContain('--space-md');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Edge Cases
// ═══════════════════════════════════════════════════════════════════════

describe('edge cases', () => {
  it('handles empty source files', () => {
    const h = createPluginHarness();
    h.transform('', srcPath('Empty.ts'));

    const css = h.load();
    expect(css).toContain('0 matched');
  });

  it('handles source with only unknown utilities', () => {
    const h = createPluginHarness();
    h.transform(
      'class="u-nonexistent-utility u-another-fake"',
      srcPath('Bad.ts')
    );

    const css = h.load();
    expect(css).toContain('0 matched, 2 unknown out of 2 total');
  });

  it('works with custom include patterns', () => {
    const h = createPluginHarness({ include: ['app/**/*.tsx'] });

    // Should NOT match default src/ pattern
    h.transform('class="u-bg-primary"', srcPath('App.ts'));
    // SHOULD match custom app/ pattern
    h.transform('class="u-p-md"', '/project/app/pages/Page.tsx');

    const css = h.load();
    expect(css).toContain('.u-p-md');
    expect(css).not.toContain('.u-bg-primary');
  });

  it('handles large number of utilities without errors', () => {
    const h = createPluginHarness();

    // Generate a source with many utilities
    const utilities = Array.from(
      { length: 50 },
      (_, i) => `u-p-${i % 2 === 0 ? 'md' : 'lg'} u-bg-primary u-flex`
    ).join(' ');
    h.transform(`class="${utilities}"`, srcPath('Large.ts'));

    const css = h.load();
    expect(css).toContain('.u-bg-primary');
    expect(css).toContain('.u-p-md');
    expect(css).toContain('.u-flex');
  });
});

describe('peelSubpath', () => {
  it('peels a POSIX replacement', () => {
    expect(peelSubpath('/r/ui-kit/src/styles', '/styles')).toBe(
      '/r/ui-kit/src'
    );
  });

  it('peels a WINDOWS replacement against a POSIX subpath', () => {
    // The regression: `find` is always `/`-separated, `replacement` comes from
    // `path.resolve`. A raw `endsWith` is false here, so every Windows build
    // silently took the unpeelable fallback. No Windows job in CI.
    expect(peelSubpath('C:\\r\\ui-kit\\src\\styles', '/styles')).toBe(
      'C:\\r\\ui-kit\\src'
    );
  });

  it('returns undefined for a RELATIVE replacement', () => {
    // These peel to '.', '..' and '' respectively — none is a usable root.
    expect(peelSubpath('./styles', '/styles')).toBeUndefined();
    expect(peelSubpath('../styles', '/styles')).toBeUndefined();
    expect(peelSubpath('/styles', '/styles')).toBeUndefined();
  });

  it('returns undefined when the replacement points elsewhere', () => {
    expect(
      peelSubpath('/r/ui-kit/src/styles/index.scss', '/styles')
    ).toBeUndefined();
    expect(peelSubpath('/somewhere/else', '/styles')).toBeUndefined();
  });

  it('does not peel a partial segment match', () => {
    expect(peelSubpath('/r/ui-kit/src/my-styles', '/styles')).toBeUndefined();
  });
});
