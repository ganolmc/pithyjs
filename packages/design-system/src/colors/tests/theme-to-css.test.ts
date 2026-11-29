import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { themeToCss } from '../theme-to-css';
import {
  colorTokenCssVars,
  colorTokenCssVarNames,
  themeModeCssVars,
} from '../token-css';
import { ThemeManager } from '../theme-manager';
import { DEFAULT_THEME } from '../default-theme';
import { createThemeFromSeed } from '../math/theme-generator';
import { parseColor } from '../utils';
import type { ThemeMode } from '../types';
import { parseCssBlocks } from './helpers/css-blocks';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Mock element that records every `style.setProperty()` call, mirroring the
 * pattern used by `theme-manager.test.ts`. The design-system vitest env is
 * `node`, so there is no real DOM to lean on.
 */
function createRecordingElement(): {
  el: HTMLElement;
  props: Map<string, string>;
  attrs: Map<string, string>;
} {
  const props = new Map<string, string>();
  const attrs = new Map<string, string>();

  const el = {
    style: {
      setProperty: vi.fn((name: string, value: string) => {
        props.set(name, value);
      }),
      removeProperty: vi.fn((name: string) => {
        props.delete(name);
      }),
      getPropertyValue: vi.fn((name: string) => props.get(name) || ''),
    },
    setAttribute: vi.fn((name: string, value: string) => {
      attrs.set(name, value);
    }),
    removeAttribute: vi.fn((name: string) => {
      attrs.delete(name);
    }),
    getAttribute: vi.fn((name: string) => attrs.get(name) || null),
  } as unknown as HTMLElement;

  return { el, props, attrs };
}

/** Capture exactly what the runtime ThemeManager writes for a given mode. */
function captureRuntimeVars(
  theme: Parameters<typeof themeToCss>[0],
  mode: ThemeMode
): Map<string, string> {
  const { el, props } = createRecordingElement();
  // Constructing the manager applies the theme; do NOT destroy() — destroy()
  // removes the very properties we are capturing.
  new ThemeManager(JSON.parse(JSON.stringify(theme)), { target: el, mode });
  return new Map(props);
}

const SEEDED_THEME = createThemeFromSeed({ primary: '#e11d48' });

// ---------------------------------------------------------------------------
// colorTokenCssVars — the single shared formatter
// ---------------------------------------------------------------------------

describe('colorTokenCssVars', () => {
  it('emits the 5 variables in a stable order', () => {
    const pairs = colorTokenCssVars('--color-primary', {
      l: 48,
      c: 0.16,
      h: 250,
    });

    expect(pairs.map(([name]) => name)).toEqual([
      '--color-primary',
      '--color-primary-rgb',
      '--color-primary-l',
      '--color-primary-c',
      '--color-primary-h',
    ]);
  });

  it('emits comma-separated rgb components (consumed as rgb(var(--x-rgb)))', () => {
    const pairs = colorTokenCssVars('--color-primary', {
      l: 48,
      c: 0.16,
      h: 250,
    });
    const rgb = new Map(pairs).get('--color-primary-rgb')!;

    expect(rgb).toMatch(/^\d+, \d+, \d+$/);
    expect(rgb).toContain(', ');
  });

  it('emits the oklch() form and percent-suffixed lightness', () => {
    const vars = new Map(
      colorTokenCssVars('--color-x', { l: 48, c: 0.16, h: 250 })
    );

    expect(vars.get('--color-x')).toBe('oklch(48% 0.16 250)');
    expect(vars.get('--color-x-l')).toBe('48%');
    expect(vars.get('--color-x-c')).toBe('0.16');
    expect(vars.get('--color-x-h')).toBe('250');
  });
});

describe('themeModeCssVars', () => {
  it('includes state variants for interactive tokens', () => {
    const vars = new Map(themeModeCssVars(DEFAULT_THEME.light, 'light'));

    expect(vars.has('--color-primary')).toBe(true);
    expect(vars.has('--color-primary-hover')).toBe(true);
    expect(vars.has('--color-primary-hover-rgb')).toBe(true);
    expect(vars.has('--color-primary-active')).toBe(true);
    expect(vars.has('--color-primary-selected')).toBe(true);
    expect(vars.has('--color-primary-disabled')).toBe(true);
  });

  it('honours a custom prefix', () => {
    const vars = new Map(
      themeModeCssVars(DEFAULT_THEME.light, 'light', '--brand')
    );
    expect(vars.has('--brand-primary')).toBe(true);
    expect(vars.has('--brand-primary-hover')).toBe(true);
  });

  it('is deterministic across calls', () => {
    expect(themeModeCssVars(DEFAULT_THEME.dark, 'dark')).toEqual(
      themeModeCssVars(DEFAULT_THEME.dark, 'dark')
    );
  });
});

// ---------------------------------------------------------------------------
// themeToCss — structure
// ---------------------------------------------------------------------------

describe('themeToCss structure', () => {
  it('groups the no-attribute fallback with its mode instead of repeating it', () => {
    // The fallback carries the default mode's values, so emitting it as its own
    // block duplicated ~12 KB of declarations verbatim — a third of the payload.
    // Grouping is equivalent (each selector keeps its own specificity).
    const css = themeToCss(DEFAULT_THEME, { defaultMode: 'light' });
    const emitted = [...css.matchAll(/^(:root[^{]*)\{/gm)].map(m =>
      m[1].trim()
    );

    expect(emitted).toEqual([
      ":root:not([data-theme]), :root[data-theme='light']",
      ":root[data-theme='dark']",
    ]);

    // The declarations appear once, not twice.
    const light = parseCssBlocks(css).get(":root[data-theme='light']")!;
    const firstToken = [...light.keys()][0];
    expect(css.match(new RegExp(`${firstToken}\\s*:`, 'g'))).toHaveLength(2); // light + dark
  });

  it('groups the fallback with dark when dark is the default mode', () => {
    const css = themeToCss(DEFAULT_THEME, { defaultMode: 'dark' });
    const emitted = [...css.matchAll(/^(:root[^{]*)\{/gm)].map(m =>
      m[1].trim()
    );

    expect(emitted).toEqual([
      ":root:not([data-theme]), :root[data-theme='dark']",
      ":root[data-theme='light']",
    ]);
  });

  it('uses the configured default mode for the bare :root block', () => {
    const lightCss = parseCssBlocks(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    );
    const darkCss = parseCssBlocks(
      themeToCss(DEFAULT_THEME, { defaultMode: 'dark' })
    );

    expect(lightCss.get(':root:not([data-theme])')).toEqual(
      lightCss.get(":root[data-theme='light']")
    );
    expect(darkCss.get(':root:not([data-theme])')).toEqual(
      darkCss.get(":root[data-theme='dark']")
    );
    expect(lightCss.get(':root:not([data-theme])')).not.toEqual(
      darkCss.get(':root:not([data-theme])')
    );
  });

  it('defaults to the design system default mode when none is given', () => {
    expect(themeToCss(DEFAULT_THEME, {})).toBe(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    );
  });

  it('produces byte-identical output for repeated calls (deterministic)', () => {
    expect(themeToCss(DEFAULT_THEME, { defaultMode: 'light' })).toBe(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    );
  });

  it('produces different values for a different seed', () => {
    const base = themeToCss(DEFAULT_THEME, { defaultMode: 'light' });
    const seeded = themeToCss(SEEDED_THEME, { defaultMode: 'light' });
    expect(seeded).not.toBe(base);
  });
});

// ---------------------------------------------------------------------------
// PARITY — the most important test in this change
// ---------------------------------------------------------------------------

describe('themeToCss / runtime writer parity', () => {
  // @codex:example pithy.design-system.colors.theme-to-css
  it('emits exactly the custom properties the runtime ThemeManager writes (light)', () => {
    const blocks = parseCssBlocks(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    );
    const emitted = blocks.get(":root[data-theme='light']")!;
    const runtime = captureRuntimeVars(DEFAULT_THEME, 'light');

    expect([...emitted.keys()].sort()).toEqual([...runtime.keys()].sort());
    for (const [name, value] of runtime) {
      expect(emitted.get(name)).toBe(value);
    }
  });

  it('emits exactly the custom properties the runtime ThemeManager writes (dark)', () => {
    const blocks = parseCssBlocks(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    );
    const emitted = blocks.get(":root[data-theme='dark']")!;
    const runtime = captureRuntimeVars(DEFAULT_THEME, 'dark');

    expect([...emitted.keys()].sort()).toEqual([...runtime.keys()].sort());
    for (const [name, value] of runtime) {
      expect(emitted.get(name)).toBe(value);
    }
  });

  it('holds for a seeded (non-default) theme in both modes', () => {
    const blocks = parseCssBlocks(
      themeToCss(SEEDED_THEME, { defaultMode: 'dark' })
    );

    for (const mode of ['light', 'dark'] as const) {
      const emitted = blocks.get(`:root[data-theme='${mode}']`)!;
      const runtime = captureRuntimeVars(SEEDED_THEME, mode);

      expect([...emitted.keys()].sort()).toEqual([...runtime.keys()].sort());
      for (const [name, value] of runtime) {
        expect(emitted.get(name)).toBe(value);
      }
    }
  });

  it('includes state variants computed by generateStateVariants, not SCSS literals', () => {
    const emitted = parseCssBlocks(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    ).get(":root[data-theme='light']")!;
    const runtime = captureRuntimeVars(DEFAULT_THEME, 'light');

    for (const state of ['hover', 'active', 'selected', 'disabled']) {
      const name = `--color-primary-${state}`;
      expect(runtime.has(name)).toBe(true);
      expect(emitted.get(name)).toBe(runtime.get(name));
    }
  });
});

// ---------------------------------------------------------------------------
// Round-trip guard
// ---------------------------------------------------------------------------

describe('themeToCss round-trip', () => {
  it('emits base token values parseable by the same parseColor loadThemeFromCSS uses', () => {
    const emitted = parseCssBlocks(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    ).get(':root:not([data-theme])')!;

    for (const token of Object.keys(DEFAULT_THEME.light)) {
      const value = emitted.get(`--color-${token}`);
      expect(value, `missing --color-${token}`).toBeDefined();

      const parsed = parseColor(value!);
      expect(parsed).toMatchObject({
        l: expect.any(Number),
        c: expect.any(Number),
        h: expect.any(Number),
      });
    }
  });

  it('round-trips a base token back to its source OKLCH value', () => {
    const emitted = parseCssBlocks(
      themeToCss(DEFAULT_THEME, { defaultMode: 'light' })
    ).get(':root:not([data-theme])')!;

    expect(parseColor(emitted.get('--color-primary')!)).toEqual(
      DEFAULT_THEME.light.primary
    );
  });
});

// ---------------------------------------------------------------------------
// Runtime is unchanged (Phase 1 guarantee)
// ---------------------------------------------------------------------------

describe('runtime writer is unchanged', () => {
  let recorder: ReturnType<typeof createRecordingElement>;

  beforeEach(() => {
    recorder = createRecordingElement();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('still writes inline vars and flips data-theme on setMode', () => {
    const manager = new ThemeManager(
      JSON.parse(JSON.stringify(DEFAULT_THEME)),
      { target: recorder.el, mode: 'light' }
    );

    expect(recorder.attrs.get('data-theme')).toBe('light');
    expect(recorder.props.get('--color-primary')).toBe(
      `oklch(${DEFAULT_THEME.light.primary.l}% ${DEFAULT_THEME.light.primary.c} ${DEFAULT_THEME.light.primary.h})`
    );

    manager.setMode('dark');

    expect(recorder.attrs.get('data-theme')).toBe('dark');
    expect(recorder.props.get('--color-primary')).toBe(
      `oklch(${DEFAULT_THEME.dark.primary.l}% ${DEFAULT_THEME.dark.primary.c} ${DEFAULT_THEME.dark.primary.h})`
    );
    expect(recorder.props.get('--color-primary-hover')).toBeDefined();

    manager.destroy();
  });

  it('remains a no-op with no target (SSR/Node)', () => {
    expect(
      () =>
        new ThemeManager(JSON.parse(JSON.stringify(DEFAULT_THEME)), {
          target: undefined as unknown as HTMLElement,
        })
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Channel-variable gate (BACKLOG #9, sub-item a)
// ---------------------------------------------------------------------------

describe('themeToCss channel-variable gate', () => {
  const CHANNELS = ['rgb', 'l', 'c', 'h'];
  const isChannel = (name: string) =>
    CHANNELS.some(s => name.endsWith(`-${s}`));

  const lightBlock = (opts: Parameters<typeof themeToCss>[1]) =>
    parseCssBlocks(themeToCss(DEFAULT_THEME, opts)).get(
      ":root[data-theme='light']"
    )!;

  it('emits all five forms when no filter is given', () => {
    const emitted = lightBlock({ defaultMode: 'light' });
    for (const suffix of CHANNELS) {
      expect(emitted.has(`--color-primary-${suffix}`)).toBe(true);
    }
  });

  it('omits every channel variable the filter rejects', () => {
    const emitted = lightBlock({
      defaultMode: 'light',
      keepChannelVar: () => false,
    });

    expect([...emitted.keys()].filter(isChannel)).toEqual([]);
    // Base tokens are unconditional — the gate must never reach them.
    expect(emitted.get('--color-primary')).toMatch(/^oklch\(/);
    expect(emitted.get('--color-primary-hover')).toMatch(/^oklch\(/);
  });

  it('keeps exactly the channel variables the filter accepts', () => {
    const wanted = new Set(['--color-overlay-rgb', '--color-primary-l']);
    const emitted = lightBlock({
      defaultMode: 'light',
      keepChannelVar: name => wanted.has(name),
    });

    expect(new Set([...emitted.keys()].filter(isChannel))).toEqual(wanted);
  });

  it('passes the suffix alongside the full name', () => {
    const emitted = lightBlock({
      defaultMode: 'light',
      keepChannelVar: (_name, suffix) => suffix === 'rgb',
    });
    const kept = [...emitted.keys()].filter(isChannel);

    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every(n => n.endsWith('-rgb'))).toBe(true);
  });

  it('gates both modes, not just the default one', () => {
    const blocks = parseCssBlocks(
      themeToCss(DEFAULT_THEME, {
        defaultMode: 'light',
        keepChannelVar: () => false,
      })
    );

    for (const mode of ['light', 'dark'] as const) {
      const block = blocks.get(`:root[data-theme='${mode}']`)!;
      expect([...block.keys()].filter(isChannel)).toEqual([]);
    }
  });

  it('honours a custom prefix when gating', () => {
    const css = themeToCss(DEFAULT_THEME, {
      defaultMode: 'light',
      prefix: '--brand',
      keepChannelVar: name => name === '--brand-primary-rgb',
    });
    const emitted = parseCssBlocks(css).get(":root[data-theme='light']")!;

    expect(emitted.has('--brand-primary-rgb')).toBe(true);
    expect(emitted.has('--brand-primary-l')).toBe(false);
    expect(emitted.has('--brand-secondary-rgb')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// PARITY UNDER THE GATE — the static sheet may shrink, never diverge
// ---------------------------------------------------------------------------

describe('gated themeToCss / runtime writer parity', () => {
  const kept = new Set(['--color-overlay-rgb', '--color-primary-rgb']);

  const gatedBlock = (mode: ThemeMode) =>
    parseCssBlocks(
      themeToCss(DEFAULT_THEME, {
        defaultMode: 'light',
        keepChannelVar: name => kept.has(name),
      })
    ).get(`:root[data-theme='${mode}']`)!;

  it.each(['light', 'dark'] as const)(
    'gated static output is a strict subset of what the runtime writes (%s)',
    mode => {
      const emitted = gatedBlock(mode);
      const runtime = captureRuntimeVars(DEFAULT_THEME, mode);

      // The hazard the gate creates: a statically-omitted var still appears
      // after hydration, so the two must never disagree about a shared name.
      for (const [name, value] of emitted) {
        expect(runtime.has(name), `${name} not written at runtime`).toBe(true);
        expect(runtime.get(name)).toBe(value);
      }
      expect(emitted.size).toBeLessThan(runtime.size);
    }
  );

  it('omits exactly the gated channel variables and nothing else', () => {
    const emitted = gatedBlock('light');
    const runtime = captureRuntimeVars(DEFAULT_THEME, 'light');

    const missing = [...runtime.keys()].filter(n => !emitted.has(n));
    const gated = [...runtime.keys()].filter(
      n => /-(rgb|l|c|h)$/.test(n) && !kept.has(n)
    );

    expect(missing.sort()).toEqual(gated.sort());
    expect(missing.length).toBeGreaterThan(0);
  });

  it('is byte-identical to the ungated sheet when the filter keeps everything', () => {
    expect(
      themeToCss(DEFAULT_THEME, {
        defaultMode: 'light',
        keepChannelVar: () => true,
      })
    ).toBe(themeToCss(DEFAULT_THEME, { defaultMode: 'light' }));
  });

  it('leaves colorTokenCssVarNames listing all five — destroy() must remove them', () => {
    // ThemeManager.destroy() removes what applyTheme() wrote, which is always
    // all five. The gate is an emission-time concern and must not leak here.
    expect(colorTokenCssVarNames('--color-primary')).toEqual([
      '--color-primary',
      '--color-primary-rgb',
      '--color-primary-l',
      '--color-primary-c',
      '--color-primary-h',
    ]);
  });
});
