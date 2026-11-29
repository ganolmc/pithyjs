import { describe, it, expect, afterEach, vi } from 'vitest';
import { resolveTheme } from '../resolve-theme';
import { initDesignSystem } from '../init';
import { destroyTheme } from '../../colors/theme-manager';
import { themeToCss } from '../../colors/theme-to-css';
import { DEFAULT_THEME } from '../../colors/default-theme';
import { createThemeFromSeed } from '../../colors/math/theme-generator';
import type { ColorsConfig } from '../types';
import { declarationsFor } from '../../colors/tests/helpers/css-blocks';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createRecordingElement(): {
  el: HTMLElement;
  props: Map<string, string>;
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

  return { el, props };
}

const SEED = { primary: '#7c3aed' } as const;

// ---------------------------------------------------------------------------
// resolveTheme
// ---------------------------------------------------------------------------

describe('resolveTheme', () => {
  // @codex:example pithy.design-system.init.resolve-theme
  it('returns the default theme when no colors config is given', () => {
    expect(resolveTheme(undefined)).toEqual(DEFAULT_THEME);
  });

  it('returns the default theme for boolean configs', () => {
    expect(resolveTheme(true)).toEqual(DEFAULT_THEME);
    expect(resolveTheme(false)).toEqual(DEFAULT_THEME);
  });

  it('returns the default theme for an object config with no seed', () => {
    expect(resolveTheme({ mode: 'dark' })).toEqual(DEFAULT_THEME);
  });

  it('generates a theme from the seed when one is configured', () => {
    const resolved = resolveTheme({ seed: SEED });

    expect(resolved).toEqual(createThemeFromSeed(SEED));
    expect(resolved.light.primary).not.toEqual(DEFAULT_THEME.light.primary);
  });

  it('is deterministic for the same seed', () => {
    expect(resolveTheme({ seed: SEED })).toEqual(resolveTheme({ seed: SEED }));
  });

  it('is DOM-free (safe to call from a Vite build context)', () => {
    // The design-system vitest env is `node` — there is no `document` here.
    expect(typeof document).toBe('undefined');
    expect(() => resolveTheme({ seed: SEED })).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Hydration parity — bootstrap writes must be a visual no-op
// ---------------------------------------------------------------------------

describe('hydration parity with the static palette', () => {
  afterEach(() => {
    destroyTheme();
    vi.clearAllMocks();
  });

  const cases: Array<{ name: string; colors: ColorsConfig }> = [
    { name: 'default config', colors: true },
    { name: 'default config, dark mode', colors: { mode: 'dark' } },
    { name: 'seeded config', colors: { seed: SEED } },
    { name: 'seeded config, dark mode', colors: { seed: SEED, mode: 'dark' } },
  ];

  for (const { name, colors } of cases) {
    it(`writes values identical to the static CSS (${name})`, () => {
      const mode =
        typeof colors === 'object' && colors.mode ? colors.mode : 'light';

      const css = themeToCss(resolveTheme(colors), { defaultMode: mode });
      const staticVars = declarationsFor(css, ':root:not([data-theme])');

      const { el, props } = createRecordingElement();
      initDesignSystem({
        colors: typeof colors === 'object' ? { ...colors, target: el } : colors,
        target: el,
        typography: false,
        shadows: false,
        radius: false,
        borders: false,
        spacing: false,
        motion: false,
        a11y: false,
        iconography: false,
      });

      const colorProps = new Map(
        [...props].filter(([varName]) => varName.startsWith('--color-'))
      );

      expect(colorProps.size).toBeGreaterThan(0);
      for (const [varName, value] of colorProps) {
        expect(staticVars.get(varName), `mismatch for ${varName}`).toBe(value);
      }
    });
  }
});
