/**
 * Static color palette emitted by the design system virtual module.
 *
 * SSG output has no JS, so `var(--color-*)` must be defined by ordinary CSS in
 * the Vite module graph rather than by the runtime ThemeManager. These tests
 * drive the plugin's `load()` hook directly (same pattern as integration.test.ts).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build, type InlineConfig } from 'vite';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { designSystemPlugin } from '../src/designSystemPlugin/plugin';
import {
  RESOLVED_VIRTUAL_MODULE_ID,
  VIRTUAL_MODULE_ID,
  type DesignSystemPluginOptions,
} from '../src/designSystemPlugin/types';

// ── Helpers ────────────────────────────────────────────────────────────

type Hook =
  | ((...a: unknown[]) => unknown)
  | { handler?: (...a: unknown[]) => unknown };

function hookCaller(plugin: ReturnType<typeof designSystemPlugin>) {
  return <T>(hookName: keyof typeof plugin, ...args: unknown[]): T => {
    const hook = plugin[hookName] as Hook | undefined;
    const handler = typeof hook === 'function' ? hook : hook?.handler;
    return (handler as (...a: unknown[]) => T)?.call(
      {} as never,
      ...(args as [])
    );
  };
}

/** Run the plugin lifecycle up to `load()` and return the virtual module CSS. */
function loadVirtualCss(opts: DesignSystemPluginOptions = {}): string {
  const plugin = designSystemPlugin({ jit: true, ...opts });
  const call = hookCaller(plugin);

  call('configResolved', { command: 'build', root: '/project' });
  call('buildStart', {});
  return call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
}

/** Extract the declarations of one selector block. */
function declarationsFor(css: string, selector: string): Map<string, string> {
  const blockRe = /([^{}]+)\{([^}]*)\}/g;
  let match: RegExpExecArray | null;

  while ((match = blockRe.exec(css)) !== null) {
    const sel = match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    // Match a selector anywhere in a comma group: themeToCss groups the
    // no-attribute fallback with its default mode rather than emitting the
    // same declarations twice, and each selector in a group applies alone.
    if (
      !sel
        .split(',')
        .map(x => x.trim())
        .includes(selector)
    )
      continue;

    const declarations = new Map<string, string>();
    for (const raw of match[2].split(';')) {
      const decl = raw.trim();
      if (!decl) continue;
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      declarations.set(decl.slice(0, idx).trim(), decl.slice(idx + 1).trim());
    }
    return declarations;
  }

  throw new Error(`Selector not found: ${selector}`);
}

/** Everything from the utilities header onward — the pre-existing output. */
function nonPalettePortion(css: string): string {
  const marker = css.indexOf('Pithy Design System - Generated Utilities');
  expect(marker).toBeGreaterThan(-1);
  return css.slice(marker);
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('design system virtual module palette', () => {
  // @codex:example pithy.vite-plugin-design-system
  it('emits a bare :root palette block with base tokens, state variants and rgb fallbacks', () => {
    const root = declarationsFor(loadVirtualCss(), ':root:not([data-theme])');

    expect(root.get('--color-primary')).toMatch(/^oklch\(/);
    expect(root.get('--color-primary-hover')).toMatch(/^oklch\(/);
    expect(root.get('--color-primary-rgb')).toMatch(/^\d+, \d+, \d+$/);
    expect(root.get('--color-surface')).toMatch(/^oklch\(/);
  });

  it('emits both data-theme blocks', () => {
    const css = loadVirtualCss();

    expect(css).toContain(":root[data-theme='light']");
    expect(css).toContain(":root[data-theme='dark']");

    const dark = declarationsFor(css, ":root[data-theme='dark']");
    expect(dark.get('--color-bg')).toMatch(/^oklch\(/);
    expect(dark.get('--color-primary-hover')).toMatch(/^oklch\(/);
  });

  it('places the palette before the generated utilities header', () => {
    const css = loadVirtualCss();
    expect(css.indexOf(':root:not([data-theme]) {')).toBeLessThan(
      css.indexOf('Generated Utilities')
    );
  });

  it('emits the palette even when JIT finds no color utilities', () => {
    // jit: true with an empty collector — no utility classes were scanned.
    const css = loadVirtualCss({ jit: true });
    expect(css).toContain('--color-primary:');
  });

  it('emits the palette in full (non-JIT) mode too', () => {
    const css = loadVirtualCss({ jit: false, devMode: 'full' });
    expect(css).toContain('--color-primary:');
    expect(css).toContain(":root[data-theme='dark']");
  });

  it('produces different values for a seeded config', () => {
    const base = declarationsFor(loadVirtualCss(), ':root:not([data-theme])');
    const seeded = declarationsFor(
      loadVirtualCss({
        designSystem: { colors: { seed: { primary: '#e11d48' } } },
      }),
      ':root:not([data-theme])'
    );

    expect(seeded.get('--color-primary')).not.toBe(base.get('--color-primary'));
    expect(seeded.get('--color-primary-hover')).not.toBe(
      base.get('--color-primary-hover')
    );
  });

  it('honours the configured default mode for the bare :root block', () => {
    const css = loadVirtualCss({ designSystem: { colors: { mode: 'dark' } } });

    expect(declarationsFor(css, ':root:not([data-theme])')).toEqual(
      declarationsFor(css, ":root[data-theme='dark']")
    );
  });

  it('leaves the non-palette portion unchanged when unseeded', () => {
    const unseeded = loadVirtualCss();
    const seeded = loadVirtualCss({
      designSystem: { colors: { seed: { primary: '#e11d48' } } },
    });

    expect(nonPalettePortion(seeded)).toBe(nonPalettePortion(unseeded));
  });

  it('is deterministic and cache-stable across repeated load() calls', () => {
    const plugin = designSystemPlugin({ jit: true });
    const call = hookCaller(plugin);

    call('configResolved', { command: 'build', root: '/project' });
    call('buildStart', {});

    const first = call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
    const second = call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});

    expect(second).toBe(first);
    expect(second).toContain('--color-primary:');
  });

  it('still resolves the public virtual module id', () => {
    const plugin = designSystemPlugin();
    const resolveId = plugin.resolveId as (id: string) => string | null;
    expect(resolveId.call({} as never, VIRTUAL_MODULE_ID)).toBe(
      RESOLVED_VIRTUAL_MODULE_ID
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Real Vite build — the palette must survive the CSS pipeline
// ═══════════════════════════════════════════════════════════════════════

const FIXTURE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-palette-'));

beforeAll(() => {
  const entry = path.join(FIXTURE_DIR, 'src', 'app', 'entry.ts');
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  fs.writeFileSync(
    entry,
    `import 'virtual:pithy-design-system';\nexport const cls = 'u-flex';\n`,
    'utf-8'
  );
});

afterAll(() => {
  fs.rmSync(FIXTURE_DIR, { recursive: true, force: true });
});

function buildConfig(pluginOpts: DesignSystemPluginOptions = {}): InlineConfig {
  return {
    root: FIXTURE_DIR,
    logLevel: 'silent',
    plugins: [designSystemPlugin({ jit: true, ...pluginOpts })],
    build: {
      write: false,
      rollupOptions: {
        input: path.join(FIXTURE_DIR, 'src', 'app', 'entry.ts'),
      },
    },
  };
}

function cssFromBuild(result: unknown): string {
  const output = Array.isArray(result) ? result[0] : result;
  const chunks =
    output && typeof output === 'object' && 'output' in output
      ? (output as { output: Array<Record<string, unknown>> }).output
      : [];
  const asset = chunks.find(
    c => c.type === 'asset' && String(c.fileName).endsWith('.css')
  );
  if (!asset) return '';
  const source = asset.source;
  return typeof source === 'string'
    ? source
    : new TextDecoder().decode(source as Uint8Array);
}

describe('palette survives a real Vite build', () => {
  it('emits the palette into the built CSS asset', async () => {
    const css = cssFromBuild(await build(buildConfig()));

    expect(css).toMatch(/--color-primary:\s*oklch\(/);
    expect(css).toMatch(/--color-primary-hover:\s*oklch\(/);
    expect(css).toMatch(/--color-primary-rgb:\s*\d+, ?\d+, ?\d+/);

    // Vite's CSS minifier drops the quotes around attribute values
    // (`[data-theme='dark']` -> `[data-theme=dark]`). The two selectors are
    // equivalent, so assert quote-agnostically.
    expect(css).toMatch(/\[data-theme=['"]?dark['"]?\]/);
    expect(css).toMatch(/\[data-theme=['"]?light['"]?\]/);
  }, 30000);

  it('emits a seeded palette into the built CSS asset', async () => {
    const css = cssFromBuild(
      await build(
        buildConfig({
          designSystem: { colors: { seed: { primary: '#e11d48' } } },
        })
      )
    );
    const plain = cssFromBuild(await build(buildConfig()));

    expect(css).toMatch(/--color-primary:\s*oklch\(/);
    expect(css).not.toBe(plain);
  }, 30000);
});
