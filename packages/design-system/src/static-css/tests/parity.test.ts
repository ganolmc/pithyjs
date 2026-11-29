/**
 * PARITY — the most important test in this change.
 *
 * For every design-system token category, the statically serialized CSS must
 * contain **exactly** the custom properties the runtime manager writes to its
 * target element: same key set, same value per key. Not a subset, not a
 * `stringContaining` — exact equality in both directions.
 *
 * Structure mirrors `colors/tests/theme-to-css.test.ts` (`createRecordingElement`
 * + `parseCssBlocks`), which guards the same invariant for the color palette.
 *
 * A failure here means a JS-disabled SSG page and a hydrated page disagree —
 * i.e. a flash of restyled content, or a token that only exists after JS runs.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';

import { designSystemToCss } from '../design-system-to-css';
import { resolveDesignSystemVars } from '../resolve-config';

import { TypographyManager } from '../../typography/core/typography-manager';
import { A11yManager } from '../../a11y/a11y-manager';
import { BorderManager } from '../../borders/border-manager';
import { ShadowManager } from '../../shadows/shadow-manager';
import { RadiusManager } from '../../radius/radius-manager';
import { SpacingManager } from '../../spacing/spacing-manager';
import { MotionManager } from '../../motion/motion-manager';
import { IconographyManager } from '../../iconography/iconography-manager';

// The harness is shared with `parity-matrix.test.ts` — two suites that compare
// runtime against emitted output must compare it the same way, or one of them
// is reporting a parity that does not hold.
import {
  CATEGORY_PREFIXES,
  captureRuntimeVars,
  createRecordingElement,
  emittedFor,
  expectExactParity,
  expectCollisionListCurrent,
  observedCollisions,
  parseCssBlocks,
  sliceByPrefix,
} from './parity-helpers';

import type { DesignSystemConfig } from '../../init/types';

// ---------------------------------------------------------------------------
// Configurations under test
// ---------------------------------------------------------------------------

/** All defaults — the `initDesignSystem()` no-argument path. */
const DEFAULT_CONFIG: DesignSystemConfig = {};

/**
 * `apps/studio-landing/pithy.config.ts` verbatim: a real, non-default config
 * exercising a custom font pair, `fluid: false`, and four non-default presets.
 */
const STUDIO_CONFIG: DesignSystemConfig = {
  colors: true,
  typography: {
    bodyFont: 'Inter',
    headingFont: 'Poppins',
    fluid: false,
  },
  shadows: { preset: 'elevated' },
  radius: { preset: 'rounded' },
  borders: { preset: 'standard' },
  spacing: { density: 'comfortable' },
  a11y: { preset: 'default' },
  iconography: { preset: 'comfortable' },
};

/** Every knob pushed off its default, including a11y control sizing. */
const EXOTIC_CONFIG: DesignSystemConfig = {
  typography: { baseSize: 18, scale: 'perfect-fourth', textWrapPretty: true },
  shadows: { preset: 'dramatic' },
  radius: { preset: 'bubble' },
  borders: { preset: 'strong' },
  spacing: { density: 'compact' },
  motion: { preset: 'snappy' },
  a11y: { preset: 'strict' },
  iconography: { preset: 'spacious' },
};

/**
 * Fluid typography in **modular** mode — the only branch that populates
 * `computed.fluidValues['body-line-height']`.
 *
 * That value is written to `--line-height-body` *after* the line-heights loop
 * has already set the same property, making it the single order-dependent
 * overwrite in `typographyCssVars()`. The other three configs all take the
 * proportional path and never reach it, so without this config a refactor could
 * reorder those two writes and no parity test would notice.
 */
const FLUID_MODULAR_CONFIG: DesignSystemConfig = {
  typography: {
    fluid: { enabled: true, mode: 'modular', minScale: 1.2, maxScale: 1.333 },
  },
};

/**
 * The opposite corner of the preset space from {@link EXOTIC_CONFIG}: the
 * *lowest* setting of every knob, so a category whose smallest preset degenerates
 * (zero-length motion, zero-radius corners, the flattest shadow curve) is
 * compared as a whole config and not only in isolation.
 *
 * `motion: 'instant'` is the reason this exists — intensity `0` is the only
 * value for which `generateMotionVariables()` short-circuits its duration
 * scaling, and no other config in this file reaches it.
 */
const MINIMAL_CONFIG: DesignSystemConfig = {
  typography: { baseSize: 14, fluid: false },
  shadows: { preset: 'flat' },
  radius: { preset: 'sharp' },
  borders: { preset: 'minimal' },
  spacing: { density: 'spacious' },
  motion: { preset: 'instant' },
  a11y: { preset: 'compact' },
  iconography: { preset: 'compact' },
};

/** Explicit `sizes` over a fluid scale: the override path both sides must take. */
const EXPLICIT_SIZES_CONFIG: DesignSystemConfig = {
  typography: {
    sizes: { xs: 'clamp(0.7rem, calc(0.66rem + 0.21vw), 0.8rem)', h1: '3rem' },
  },
};

/**
 * `iconography.scaleFactor` with **no** preset — the only public option in the
 * design system that promotes a category's preset to `'custom'`, and the only
 * non-preset numeric knob `DesignSystemConfig` exposes.
 *
 * The four original configs all pass a preset, so the promotion branch was
 * unreachable from this suite.
 */
const CUSTOM_SCALE_CONFIG: DesignSystemConfig = {
  iconography: { scaleFactor: 1.4 },
  shadows: { preset: 'soft' },
  radius: { preset: 'subtle' },
  motion: { preset: 'calm' },
};

const CONFIGS: Array<[string, DesignSystemConfig]> = [
  ['default config', DEFAULT_CONFIG],
  ['studio-landing config', STUDIO_CONFIG],
  ['exotic config', EXOTIC_CONFIG],
  ['fluid modular config', FLUID_MODULAR_CONFIG],
  ['minimal config', MINIMAL_CONFIG],
  ['custom icon scale config', CUSTOM_SCALE_CONFIG],
  ['explicit sizes config', EXPLICIT_SIZES_CONFIG],
];

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Per-category parity against the real managers
// ---------------------------------------------------------------------------

describe.each(CONFIGS)('parity — %s', (_label, config) => {
  const css = designSystemToCss(config, { defaultMode: 'light' });
  const shared = new Map(parseCssBlocks(css).get(':root') ?? []);

  /**
   * Restrict an emitted block to the keys a single manager owns.
   *
   * Slicing by *runtime* keys makes `expectExactParity`'s key-set assertion
   * one-directional — `emitted ⊆ runtime` holds by construction, so a property
   * the serializer emits and no manager writes can never be caught. That is
   * unavoidable for typography (which deliberately emits static-only tokens; see
   * the `static-only tokens` block below), borders and a11y, whose properties
   * span several prefixes.
   *
   * The five categories with a clean namespace use {@link sliceByPrefix}
   * instead, which keeps the assertion bidirectional for them.
   */
  function slice(keys: Iterable<string>): Map<string, string> {
    const out = new Map<string, string>();
    for (const k of keys) {
      const v = shared.get(k);
      if (v !== undefined) out.set(k, v);
    }
    return out;
  }

  // @codex:example pithy.design-system.static-css.design-system-to-css
  it('typography: emits exactly what TypographyManager writes', () => {
    const typoOpts =
      typeof config.typography === 'object' ? config.typography : undefined;
    const runtime = captureRuntimeVars(el => {
      new TypographyManager(typoOpts, { target: el, immediate: true });
    });

    expectExactParity(runtime, slice(runtime.keys()), 'typography');
  });

  it('a11y: emits exactly what A11yManager writes', () => {
    const a11yOpts = typeof config.a11y === 'object' ? config.a11y : {};
    const runtime = captureRuntimeVars(el => {
      new A11yManager({
        ...a11yOpts,
        target: el,
        // OS preference detection is unavailable at build time; the manager's
        // pre-matchMedia state is what static CSS can reproduce.
        listenToPreferences: false,
      });
    });

    expectExactParity(runtime, slice(runtime.keys()), 'a11y');
  });

  it('borders: emits exactly what BorderManager writes (incl. primitive widths)', () => {
    const borderOpts = typeof config.borders === 'object' ? config.borders : {};
    const runtime = captureRuntimeVars(el => {
      new BorderManager({ ...borderOpts, target: el });
    });

    expectExactParity(runtime, slice(runtime.keys()), 'borders');

    // The four properties that used to bypass the generator entirely.
    for (const level of ['hairline', 'thin', 'medium', 'thick']) {
      expect(runtime.has(`--border-width-${level}`)).toBe(true);
      expect(shared.get(`--border-width-${level}`)).toBe(
        runtime.get(`--border-width-${level}`)
      );
    }
  });

  it('radius: emits exactly what RadiusManager writes', () => {
    const radiusOpts = typeof config.radius === 'object' ? config.radius : {};
    const runtime = captureRuntimeVars(el => {
      new RadiusManager({ ...radiusOpts, target: el });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(shared, CATEGORY_PREFIXES.radius),
      'radius'
    );
  });

  it('the documented cross-module collision list matches reality', () => {
    // Both directions, so the allowlist cannot rot. A stale entry is the
    // dangerous case: it exempts a name from the value check forever, which
    // would hide a genuine divergence on that exact name later.
    const typographyRuntime = captureRuntimeVars(el => {
      new TypographyManager(undefined, { target: el, immediate: true });
    });
    const spacingOpts2 =
      typeof config.spacing === 'object' ? config.spacing : {};
    const spacingRuntime = captureRuntimeVars(el => {
      new SpacingManager({ ...spacingOpts2, target: el });
    });

    expectCollisionListCurrent(
      observedCollisions([typographyRuntime, spacingRuntime])
    );
  });

  it('spacing: emits exactly what SpacingManager writes', () => {
    const spacingOpts =
      typeof config.spacing === 'object' ? config.spacing : {};
    const runtime = captureRuntimeVars(el => {
      new SpacingManager({ ...spacingOpts, target: el });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(shared, CATEGORY_PREFIXES.spacing),
      'spacing'
    );
  });

  it('motion: emits exactly what MotionManager writes', () => {
    const motionOpts = typeof config.motion === 'object' ? config.motion : {};
    const runtime = captureRuntimeVars(el => {
      new MotionManager({
        ...motionOpts,
        target: el,
        // The reduced-motion listener zeroes intensity at runtime; build-time
        // CSS cannot observe the OS preference.
        respectReducedMotion: false,
      });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(shared, CATEGORY_PREFIXES.motion),
      'motion'
    );
  });

  it('iconography: emits exactly what IconographyManager writes', () => {
    const iconOpts =
      typeof config.iconography === 'object' ? config.iconography : {};
    const runtime = captureRuntimeVars(el => {
      new IconographyManager({ ...iconOpts, target: el });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(shared, CATEGORY_PREFIXES.iconography),
      'iconography'
    );
  });

  it('shadows: emits exactly what ShadowManager writes, per mode', () => {
    const shadowOpts = typeof config.shadows === 'object' ? config.shadows : {};

    for (const mode of ['light', 'dark'] as const) {
      const runtime = captureRuntimeVars(el => {
        new ShadowManager({ ...shadowOpts, target: el, mode });
      });

      expectExactParity(
        runtime,
        sliceByPrefix(emittedFor(css, mode), CATEGORY_PREFIXES.shadows),
        `shadows (${mode})`
      );
    }
  });
});

// ---------------------------------------------------------------------------
// No manager property may be missing from the stylesheet
// ---------------------------------------------------------------------------

/**
 * Drive every manager against a SINGLE element, in `initDesignSystem()`'s order
 * (typography → shadows → radius → borders → spacing → motion → a11y →
 * iconography), so the resulting map is the exact inline state a hydrated page
 * ends up in — cross-module overwrites included.
 */
function captureCompositeRuntimeVars(
  config: DesignSystemConfig,
  mode: 'light' | 'dark'
): Map<string, string> {
  const { el, props } = createRecordingElement();
  const opt = <T extends object>(v: boolean | T | undefined): Partial<T> =>
    typeof v === 'object' && v !== null ? v : {};
  const on = (v: unknown) => v === undefined || v !== false;

  if (on(config.typography)) {
    new TypographyManager(
      typeof config.typography === 'object' ? config.typography : undefined,
      { target: el, immediate: true }
    );
  }
  if (on(config.shadows)) {
    new ShadowManager({ ...opt(config.shadows), target: el, mode });
  }
  if (on(config.radius)) {
    new RadiusManager({ ...opt(config.radius), target: el });
  }
  if (on(config.borders)) {
    new BorderManager({ ...opt(config.borders), target: el });
  }
  if (on(config.spacing)) {
    new SpacingManager({ ...opt(config.spacing), target: el });
  }
  if (on(config.motion)) {
    new MotionManager({
      ...opt(config.motion),
      target: el,
      respectReducedMotion: false,
    });
  }
  if (on(config.a11y)) {
    new A11yManager({
      ...opt(config.a11y),
      target: el,
      listenToPreferences: false,
    });
  }
  if (on(config.iconography)) {
    new IconographyManager({ ...opt(config.iconography), target: el });
  }

  return new Map(props);
}

describe('composite parity — the hydrated DOM state', () => {
  it.each(CONFIGS)(
    '%s: emitted CSS reproduces the full inline state, in both modes',
    (_label, config) => {
      const css = designSystemToCss(config, { defaultMode: 'light' });

      for (const mode of ['light', 'dark'] as const) {
        const runtime = captureCompositeRuntimeVars(config, mode);
        const emitted = emittedFor(css, mode);

        const missing = [...runtime.keys()].filter(k => !emitted.has(k));
        expect(
          missing,
          `${mode}: properties written at runtime but never emitted`
        ).toEqual([]);

        for (const [name, value] of runtime) {
          expect(emitted.get(name), `${mode}: value for ${name}`).toBe(value);
        }
      }
    }
  );
});

// ---------------------------------------------------------------------------
// Extras: statically-only tokens must NOT collide with runtime writes
// ---------------------------------------------------------------------------

describe('static-only tokens', () => {
  it('emits tokens no manager writes, and never shadows one that a manager does', () => {
    const css = designSystemToCss(DEFAULT_CONFIG, { defaultMode: 'light' });
    const emitted = emittedFor(css, 'light');

    const runtime = captureRuntimeVars(el => {
      new TypographyManager(undefined, { target: el, immediate: true });
    });

    // These are referenced by UI Kit SCSS but written by no manager.
    for (const name of [
      '--inline-code-font-size',
      '--inline-code-padding-block',
      '--inline-code-padding-inline',
      '--inline-code-margin-inline',
      '--leading-tight',
      '--leading-snug',
      '--leading-normal',
      '--grid-auto-min',
    ]) {
      expect(emitted.has(name), `${name} should be emitted`).toBe(true);
      expect(
        runtime.has(name),
        `${name} must NOT be written by the runtime (no drift risk)`
      ).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Disabled modules
// ---------------------------------------------------------------------------

describe('module gating', () => {
  it('omits a category entirely when it is disabled', () => {
    const css = designSystemToCss(
      { typography: false, shadows: false, motion: false },
      { defaultMode: 'light' }
    );

    expect(css).not.toContain('--font-family-body');
    expect(css).not.toContain('--shadow-sm');
    expect(css).not.toContain('--motion-duration-fast');
    // …but untouched categories are still there.
    expect(css).toContain('--focus-ring-width');
  });

  it('drops the mode-scoped blocks when nothing is mode-dependent', () => {
    const css = designSystemToCss({ shadows: false }, { defaultMode: 'light' });
    const selectors = [...parseCssBlocks(css).keys()];

    expect(selectors).toEqual([':root']);
  });

  it('resolveDesignSystemVars puts only shadows in the per-mode records', () => {
    const { light, dark } = resolveDesignSystemVars(DEFAULT_CONFIG);

    expect(Object.keys(light).length).toBeGreaterThan(0);
    expect(Object.keys(light).every(k => k.startsWith('--shadow-'))).toBe(true);
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });
});
