/**
 * Structural / determinism guards for the static token serializer.
 *
 * Parity with the runtime managers lives in `parity.test.ts`; this file covers
 * the stylesheet's *shape*: selector strategy, default-mode selection,
 * determinism, and config sensitivity.
 */

import { describe, it, expect } from 'vitest';

import { designSystemToCss } from '../design-system-to-css';
import { resolveDesignSystemVars } from '../resolve-config';
import type { DesignSystemConfig } from '../../init/types';
import {
  GRID_AUTO_MIN,
  GRID_FLUID_MIN_COLUMN_WIDTH,
} from '../../layout/grid-tokens';
// Shared with both parity suites — a third private copy of the block parser is
// three chances for the suites to disagree about what "emitted" means.
import { parseCssBlocks } from './parity-helpers';

const STUDIO_CONFIG: DesignSystemConfig = {
  typography: { bodyFont: 'Inter', headingFont: 'Poppins', fluid: false },
  shadows: { preset: 'elevated' },
  radius: { preset: 'rounded' },
  borders: { preset: 'standard' },
  spacing: { density: 'comfortable' },
  a11y: { preset: 'default' },
  iconography: { preset: 'comfortable' },
};

describe('designSystemToCss structure', () => {
  it('emits :root then the three mode-scoped blocks, in order', () => {
    const selectors = [
      ...parseCssBlocks(designSystemToCss({}, { defaultMode: 'light' })).keys(),
    ];

    expect(selectors).toEqual([
      ':root',
      ':root:not([data-theme])',
      ":root[data-theme='light']",
      ":root[data-theme='dark']",
    ]);
  });

  it('uses the configured default mode for the unqualified block', () => {
    const lightBlocks = parseCssBlocks(
      designSystemToCss({}, { defaultMode: 'light' })
    );
    const darkBlocks = parseCssBlocks(
      designSystemToCss({}, { defaultMode: 'dark' })
    );

    expect(lightBlocks.get(':root:not([data-theme])')).toEqual(
      lightBlocks.get(":root[data-theme='light']")
    );
    expect(darkBlocks.get(':root:not([data-theme])')).toEqual(
      darkBlocks.get(":root[data-theme='dark']")
    );
    expect(lightBlocks.get(':root:not([data-theme])')).not.toEqual(
      darkBlocks.get(':root:not([data-theme])')
    );
  });

  it('defaults to the design system default mode when none is given', () => {
    expect(designSystemToCss({}, {})).toBe(
      designSystemToCss({}, { defaultMode: 'light' })
    );
  });

  it('produces byte-identical output for repeated calls (deterministic)', () => {
    expect(designSystemToCss(STUDIO_CONFIG, { defaultMode: 'light' })).toBe(
      designSystemToCss(STUDIO_CONFIG, { defaultMode: 'light' })
    );
  });

  it('reflects the configured fonts rather than the system stack', () => {
    const css = designSystemToCss(STUDIO_CONFIG, { defaultMode: 'light' });
    const root = parseCssBlocks(css).get(':root')!;

    expect(root.get('--font-family-body')).toContain('Inter');
    expect(root.get('--font-family-heading')).toContain('Poppins');
    // `fluid: false` means fixed rem sizes, not a clamp().
    expect(root.get('--font-size-body')).toMatch(/rem$/);
    expect(root.has('--fluid-ratio')).toBe(false);
  });

  it('differs from the default config (presets actually take effect)', () => {
    expect(designSystemToCss(STUDIO_CONFIG, {})).not.toBe(
      designSystemToCss({}, {})
    );
  });

  it('covers every category the SSG output needs', () => {
    const root = parseCssBlocks(
      designSystemToCss(STUDIO_CONFIG, { defaultMode: 'light' })
    ).get(':root')!;

    for (const name of [
      '--font-family-body',
      '--font-size-body',
      '--font-weight-bold',
      '--line-height-body',
      '--body-letter-spacing',
      '--control-padding-y',
      '--control-min-height',
      '--focus-ring-width',
      '--state-hover-opacity',
      '--motion-duration-normal',
      '--motion-easing-standard',
      '--border-width-thin',
      '--grid-auto-min',
      '--inline-code-font-size',
      '--leading-snug',
    ]) {
      expect(root.has(name), `missing ${name}`).toBe(true);
    }
  });

  it('emits shadows in the mode-scoped blocks, not the flat one', () => {
    const blocks = parseCssBlocks(
      designSystemToCss(STUDIO_CONFIG, { defaultMode: 'light' })
    );

    expect(blocks.get(':root')!.has('--shadow-sm')).toBe(false);
    expect(blocks.get(":root[data-theme='dark']")!.has('--shadow-sm')).toBe(
      true
    );
  });

  it('emits no empty rule blocks', () => {
    const css = designSystemToCss({}, {});
    expect(css).not.toMatch(/\{\s*\}/);
  });
});

describe('resolveDesignSystemVars', () => {
  it('is deterministic', () => {
    expect(resolveDesignSystemVars(STUDIO_CONFIG)).toEqual(
      resolveDesignSystemVars(STUDIO_CONFIG)
    );
  });

  it('treats an omitted category as enabled (initDesignSystem semantics)', () => {
    expect(resolveDesignSystemVars({}).shared['--focus-ring-width']).toBe(
      resolveDesignSystemVars({ a11y: true }).shared['--focus-ring-width']
    );
  });

  it('treats `false` as disabled', () => {
    expect(
      resolveDesignSystemVars({ a11y: false }).shared['--focus-ring-width']
    ).toBeUndefined();
  });

  it('always defines --grid-auto-min, which has no manager at all', () => {
    expect(resolveDesignSystemVars({}).shared['--grid-auto-min']).toBe('200px');
  });

  // Regression guard: this sheet is served in dev and `vite build` too, not only
  // in SSG, so declaring `--grid-auto-min` must not relayout auto-fit grids that
  // rely on the utility's fallback. Emitting anything other than that literal —
  // e.g. GRID_FLUID_MIN_COLUMN_WIDTH (9.375rem), which is the unrelated
  // fixed-column collapse floor — silently changes every such grid.
  it('emits exactly the fallback baked into the u-grid-auto-* utilities', () => {
    expect(resolveDesignSystemVars({}).shared['--grid-auto-min']).toBe(
      GRID_AUTO_MIN
    );
    expect(GRID_AUTO_MIN).not.toBe(GRID_FLUID_MIN_COLUMN_WIDTH);
  });
});
