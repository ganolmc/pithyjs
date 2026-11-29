/**
 * PARITY MATRIX — every preset each of the five late-unified categories accepts.
 *
 * `parity.test.ts` pins six curated *whole-config* scenarios. That is enough to
 * catch a broken default, but a preset-conditional branch (a preset that
 * overrides durations, a scale factor that changes rounding) can diverge between
 * the runtime manager and the static serializer while all six stay green.
 *
 * This suite sweeps the option surface instead:
 *
 * | category    | matrix                                                     |
 * |-------------|------------------------------------------------------------|
 * | shadows     | 4 presets × 2 modes                                        |
 * | radius      | 4 presets                                                  |
 * | spacing     | 3 densities                                                |
 * | motion      | 5 presets                                                  |
 * | iconography | 3 presets + 7 scale factors (they do NOT multiply — an     |
 * |             | explicit scaleFactor overrides the preset outright, so      |
 * |             | preset × factor collapses to just the factor)              |
 *
 * It also pins the *structural* invariants that make the matrix redundant. The
 * matrix can only ever sample; the structural rules are what make divergence
 * impossible in the first place:
 *
 * 1. the serializer never imports a module's raw token records, and
 * 2. it passes the module config **straight through** to that module's resolver
 *    rather than hand-picking fields.
 *
 * Both are asserted against the *comment-stripped* source. Asserting against raw
 * text is worthless here: this file's own prose names every builder, so a
 * `toContain(fn)` check passes even with every import and call site deleted.
 */

import { readFileSync } from 'node:fs';
import { describe, it, expect, afterEach, vi } from 'vitest';

import { designSystemToCss } from '../design-system-to-css';

import { ShadowManager } from '../../shadows/shadow-manager';
import { RadiusManager } from '../../radius/radius-manager';
import { SpacingManager } from '../../spacing/spacing-manager';
import { MotionManager } from '../../motion/motion-manager';
import { IconographyManager } from '../../iconography/iconography-manager';

import { resolveShadowState, shadowCssVars } from '../../shadows/shadow-vars';
import { resolveRadiusState, radiusCssVars } from '../../radius/radius-vars';
import {
  resolveSpacingState,
  spacingCssVars,
} from '../../spacing/spacing-vars';
import { resolveMotionConfig, motionCssVars } from '../../motion/motion-vars';
import {
  resolveIconographyConfig,
  iconographyCssVars,
} from '../../iconography/iconography-vars';

import { SHADOW_PRESETS } from '../../shadows/_generated/tokens';
import { RADIUS_PRESETS } from '../../radius/_generated/tokens';
import {
  MOTION_PRESETS,
  DEFAULT_PRESET as DEFAULT_MOTION_PRESET,
} from '../../motion/_generated/tokens';
import { PRESET_NAMES as ICONOGRAPHY_PRESETS } from '../../iconography/_generated/tokens';

import {
  CATEGORY_PREFIXES,
  captureRuntimeVars,
  emittedFor,
  expectExactParity,
  parseCssBlocks,
  sliceByPrefix,
} from './parity-helpers';

import type { DesignSystemConfig } from '../../init/types';
import type { SpacingDensity } from '../../spacing/types';

const SPACING_DENSITIES: SpacingDensity[] = [
  'compact',
  'comfortable',
  'spacious',
];

/** Scale factors chosen to straddle 1 and to hit `computeEffectiveSize` rounding. */
const SCALE_FACTORS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2];

const MODES = ['light', 'dark'] as const;

afterEach(() => {
  vi.clearAllMocks();
});

/** Every declaration the serializer emits into the flat `:root` block. */
function sharedBlock(config: DesignSystemConfig): Map<string, string> {
  const css = designSystemToCss(config, { defaultMode: 'light' });
  return new Map(parseCssBlocks(css).get(':root') ?? []);
}

// ---------------------------------------------------------------------------
// The structural invariants
// ---------------------------------------------------------------------------

/**
 * Strip block and line comments so an assertion is about *code*, not prose.
 *
 * The `[^:]` guard keeps a bare `https://` from being mistaken for a line
 * comment; URLs inside block comments are already gone by then.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * The five categories whose builders were extracted for BACKLOG #19, with the
 * module paths and call shapes the serializer must use for each.
 */
const UNIFIED_CATEGORIES = [
  {
    category: 'shadows',
    moduleDir: 'shadows',
    builderModule: 'shadows/shadow-vars',
    resolver: 'resolveShadowState',
    formatter: 'shadowCssVars',
  },
  {
    category: 'radius',
    moduleDir: 'radius',
    builderModule: 'radius/radius-vars',
    resolver: 'resolveRadiusState',
    formatter: 'radiusCssVars',
  },
  {
    category: 'spacing',
    moduleDir: 'spacing',
    builderModule: 'spacing/spacing-vars',
    resolver: 'resolveSpacingState',
    formatter: 'spacingCssVars',
  },
  {
    category: 'motion',
    moduleDir: 'motion',
    builderModule: 'motion/motion-vars',
    resolver: 'resolveMotionConfig',
    formatter: 'motionCssVars',
  },
  {
    category: 'iconography',
    moduleDir: 'iconography',
    builderModule: 'iconography/iconography-vars',
    resolver: 'resolveIconographyConfig',
    formatter: 'iconographyCssVars',
  },
] as const;

describe('parity by construction — the serializer shares the builders', () => {
  const raw = readFileSync(
    new URL('../resolve-config.ts', import.meta.url),
    'utf8'
  );
  const code = stripComments(raw);

  it('the comment stripper leaves the code intact', () => {
    // Without this, every assertion below could pass vacuously on an empty
    // string — the failure mode the raw-text version of this guard actually had.
    expect(code).toContain('export function resolveDesignSystemVars');
    expect(code).toContain("from '../shared/config-resolution'");
    // …and genuinely removed the prose. The header comment names every builder;
    // that is exactly why the raw source is not a safe thing to assert on.
    expect(code).not.toContain('BACKLOG');
    expect(raw.length).toBeGreaterThan(code.length);
  });

  // @codex:example pithy.design-system.static-css.resolve-config
  it.each(UNIFIED_CATEGORIES)(
    '$category: imports no raw token records — only the shared builder',
    ({ category, moduleDir, builderModule }) => {
      // Import specifiers rather than symbol names: complete (it also bans the
      // generator entrypoints — `generateRadiusTokens`, `generateAllCSSVariables`
      // — that a symbol list kept missing) and immune to a doc comment tripping
      // it, since `code` has no comments left.
      const banned = [
        `from '../${moduleDir}/_generated/tokens'`,
        `from '../${moduleDir}/tokens'`,
      ];
      const reached = banned.filter(spec => code.includes(spec));

      expect(
        reached,
        `resolve-config.ts imports ${reached.join(', ')}. Everything ${category} ` +
          `needs comes from '../${builderModule}'; reaching past it means the ` +
          `serializer is re-deriving the manager's state, which drifts with no ` +
          `compile error and no test failure.`
      ).toEqual([]);
    }
  );

  it.each(UNIFIED_CATEGORIES)(
    '$category: calls the shared resolver and formatter',
    ({ builderModule, resolver, formatter }) => {
      expect(code, `must import from '../${builderModule}'`).toContain(
        `from '../${builderModule}'`
      );

      // A CALL, not a mention. `toContain(name)` was satisfied by the header
      // comment alone.
      for (const fn of [resolver, formatter]) {
        expect(
          new RegExp(`\\b${fn}\\s*\\(`).test(code),
          `resolve-config.ts must CALL ${fn}(), not merely name it`
        ).toBe(true);
      }
    }
  );

  it.each(UNIFIED_CATEGORIES)(
    '$category: passes the module config straight through, without picking fields',
    ({ category, resolver }) => {
      // Hand-picking fields (`resolveShadowState({ preset: opts.preset ?? … })`)
      // recreates the duplication one layer up: it mirrors `init/init.ts`'s
      // forwarding list, so a new option on the module config reaches the runtime
      // manager and silently misses the static sheet. Every resolver applies its
      // own defaults and ignores `target`, so the whole object can go in.
      expect(
        new RegExp(`\\b${resolver}\\(opts\\)`).test(code),
        `resolve-config.ts must call ${resolver}(opts) — passing the whole ` +
          `${category} config through, not a hand-picked field list.`
      ).toBe(true);
    }
  );
});

// ---------------------------------------------------------------------------
// Shadows — 4 presets × 2 modes
// ---------------------------------------------------------------------------

describe('shadows matrix', () => {
  const cases = SHADOW_PRESETS.flatMap(preset =>
    MODES.map(mode => [preset, mode] as const)
  );

  it.each(cases)('preset %s / %s mode: exact parity', (preset, mode) => {
    const css = designSystemToCss(
      { shadows: { preset } },
      { defaultMode: 'light' }
    );
    const runtime = captureRuntimeVars(el => {
      new ShadowManager({ preset, target: el, mode });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(emittedFor(css, mode), CATEGORY_PREFIXES.shadows),
      `shadows ${preset}/${mode}`
    );
  });

  /**
   * The manager delegates to the shared builder — `apply()` writes exactly
   * `shadowCssVars(this.state, …)` and the constructor stores
   * `resolveShadowState(options)` unmodified.
   *
   * Necessarily near-tautological (the manager *is* the builder now), which is
   * the point: it is executable documentation of the delegation, and it fails
   * the moment a manager starts post-processing what the builder returned. The
   * option set is the richest one the module accepts, so the resolver branches
   * that no public `DesignSystemConfig` can reach are still executed.
   */
  it('delegates to the shared builder across the full option surface', () => {
    const options = {
      preset: 'soft',
      base: { blur: 11, opacity: 0.42 },
      ratios: { depthRatio: 1.37 },
    } as const;

    for (const mode of MODES) {
      const runtime = captureRuntimeVars(el => {
        new ShadowManager({ ...options, target: el, mode });
      });

      expect(shadowCssVars(resolveShadowState(options), mode)).toEqual(
        Object.fromEntries(runtime)
      );
    }
  });
});

// ---------------------------------------------------------------------------
// Radius — 4 presets
// ---------------------------------------------------------------------------

describe('radius matrix', () => {
  it.each(RADIUS_PRESETS)('preset %s: exact parity', preset => {
    const runtime = captureRuntimeVars(el => {
      new RadiusManager({ preset, target: el });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(
        sharedBlock({ radius: { preset } }),
        CATEGORY_PREFIXES.radius
      ),
      `radius ${preset}`
    );
  });

  /** See the shadows delegation case for why this is deliberately thin. */
  it('delegates to the shared builder across the full option surface', () => {
    const options = { scale: { baseRadius: 7, scaleFactor: 1.9 } };
    const runtime = captureRuntimeVars(el => {
      new RadiusManager({ ...options, target: el });
    });

    expect(radiusCssVars(resolveRadiusState(options))).toEqual(
      Object.fromEntries(runtime)
    );
  });
});

// ---------------------------------------------------------------------------
// Spacing — 3 densities
// ---------------------------------------------------------------------------

describe('spacing matrix', () => {
  it.each(SPACING_DENSITIES)('density %s: exact parity', density => {
    const runtime = captureRuntimeVars(el => {
      new SpacingManager({ density, target: el });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(
        sharedBlock({ spacing: { density } }),
        CATEGORY_PREFIXES.spacing
      ),
      `spacing ${density}`
    );
  });

  /**
   * See the shadows delegation case. `scale` and `semantics` are the divergence
   * the shared builder removed: the serializer used to hardcode
   * `scalePresets[DEFAULT_SCALE]` and `defaultSemanticConfig`, so a manager
   * configured with either would have silently disagreed with the static sheet.
   */
  it('delegates to the shared builder across the full option surface', () => {
    const options = {
      density: 'compact',
      scale: { baseSpace: 0.3, scaleFactor: 1.8, fluidFactor: 0.5 },
      semantics: { gutter: { horizontal: 'xl', vertical: 'xs' } },
    } as const;

    const runtime = captureRuntimeVars(el => {
      new SpacingManager({ ...options, target: el });
    });

    expect(spacingCssVars(resolveSpacingState(options))).toEqual(
      Object.fromEntries(runtime)
    );
  });
});

// ---------------------------------------------------------------------------
// Motion — 5 presets
// ---------------------------------------------------------------------------

describe('motion matrix', () => {
  it.each(MOTION_PRESETS)('preset %s: exact parity', preset => {
    const runtime = captureRuntimeVars(el => {
      new MotionManager({ preset, target: el, respectReducedMotion: false });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(
        sharedBlock({ motion: { preset } }),
        CATEGORY_PREFIXES.motion
      ),
      `motion ${preset}`
    );
  });

  it.each([0, 0.25, 0.7, 1, 1.5, 2])(
    'intensity %s: exact parity with the manager',
    intensity => {
      const runtime = captureRuntimeVars(el => {
        new MotionManager({
          intensity,
          target: el,
          respectReducedMotion: false,
        });
      });

      expect(motionCssVars(resolveMotionConfig({ intensity }))).toEqual(
        Object.fromEntries(runtime)
      );
    }
  );

  /**
   * `resolveMotionConfig()` applies the resolved preset's `durations` overlay
   * unconditionally, where `MotionManager`'s old constructor applied it only
   * inside `if (options.preset && isValidPreset(options.preset))`. That is a
   * real semantic change, invisible today because no preset in
   * `motion/_generated/tokens.ts` defines `durations` — and invisible to the
   * byte-identical check for the same reason.
   *
   * This pins the equivalence the change assumes, so the day a preset gains a
   * `durations` block, "no options" and "the default preset" are forced to stay
   * the same state instead of quietly diverging.
   */
  it('treats "no options" as "the default preset"', () => {
    expect(resolveMotionConfig({})).toEqual(
      resolveMotionConfig({ preset: DEFAULT_MOTION_PRESET })
    );
  });

  /** See the shadows delegation case for why this is deliberately thin. */
  it('delegates to the shared builder across the full option surface', () => {
    const options = {
      preset: 'calm',
      durations: { fast: 42, slow: 999 },
      easings: { standard: 'cubic-bezier(0.1, 0.2, 0.3, 0.4)' },
      distances: { subtle: 3 },
      scales: { big: 0.55 },
    } as const;

    const runtime = captureRuntimeVars(el => {
      new MotionManager({
        ...options,
        target: el,
        respectReducedMotion: false,
      });
    });

    expect(motionCssVars(resolveMotionConfig(options))).toEqual(
      Object.fromEntries(runtime)
    );
  });
});

// ---------------------------------------------------------------------------
// Iconography — 3 presets, then 7 scale factors
//
// These do NOT multiply. An explicit `scaleFactor` overwrites the preset's and
// promotes `preset` to `'custom'`, and `preset` feeds nothing else into
// `generateIconographyVariables()`. So `preset × factor` produces exactly as
// many distinct records as `factor` alone — sweeping 21 combinations would be 21
// runs of 7 configs.
// ---------------------------------------------------------------------------

describe('iconography matrix', () => {
  it.each(ICONOGRAPHY_PRESETS)('preset %s: exact parity', preset => {
    const runtime = captureRuntimeVars(el => {
      new IconographyManager({ preset, target: el });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(
        sharedBlock({ iconography: { preset } }),
        CATEGORY_PREFIXES.iconography
      ),
      `icons ${preset}`
    );
  });

  it.each(SCALE_FACTORS)('scaleFactor %s: exact parity', sf => {
    const runtime = captureRuntimeVars(el => {
      new IconographyManager({ scaleFactor: sf, target: el });
    });

    expectExactParity(
      runtime,
      sliceByPrefix(
        sharedBlock({ iconography: { scaleFactor: sf } }),
        CATEGORY_PREFIXES.iconography
      ),
      `icons @${sf}`
    );
  });

  it('an explicit scaleFactor overrides the preset entirely', () => {
    // The reason the two axes above are swept separately rather than crossed.
    for (const preset of ICONOGRAPHY_PRESETS) {
      expect(
        resolveIconographyConfig({ preset, scaleFactor: 1.4 }),
        `preset ${preset} must not survive an explicit scaleFactor`
      ).toEqual(resolveIconographyConfig({ scaleFactor: 1.4 }));
    }
    expect(resolveIconographyConfig({ scaleFactor: 1.4 }).preset).toBe(
      'custom'
    );
  });

  /** See the shadows delegation case for why this is deliberately thin. */
  it('delegates to the shared builder across the full option surface', () => {
    const options = {
      preset: 'compact',
      sizes: { md: 21 },
      weights: { md: 555 },
      buttonSizes: { md: 41 },
      strokes: { regular: 1.75 },
    } as const;

    const runtime = captureRuntimeVars(el => {
      new IconographyManager({ ...options, target: el });
    });

    expect(iconographyCssVars(resolveIconographyConfig(options))).toEqual(
      Object.fromEntries(runtime)
    );
  });
});
