/** @codex
{
  "id": "pithy.design-system.manifest.tests",
  "title": "Design System Manifest Tests",
  "category": "types"
}
*/

import { describe, it, expect } from 'vitest';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESIGN_SYSTEM_MANIFEST } from '../_generated/manifest';
// Shared with the generator — single discovery + build + presentational source of truth.
import {
  discoverModules,
  PRESENTATIONAL,
  buildManifest,
} from '../_scripts/lib.mjs';
import type { TokenModule } from '../types';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC_DIR = resolve(HERE, '..', '..');

const SOURCE_MODULES = discoverModules(SRC_DIR);

describe('DESIGN_SYSTEM_MANIFEST', () => {
  // @codex:example pithy.design-system.manifest
  it('includes every design-system module that has a tokens.json', () => {
    for (const mod of SOURCE_MODULES) {
      expect(
        DESIGN_SYSTEM_MANIFEST.modules[mod],
        `module ${mod} missing`
      ).toBeDefined();
    }
    expect(DESIGN_SYSTEM_MANIFEST.moduleNames).toEqual(SOURCE_MODULES);
  });

  it('discovers modules from source rather than hardcoding (sanity floor)', () => {
    // The DS shipped 10 token modules at PR-A time; the manifest must never
    // silently drop below the discovered source set.
    expect(SOURCE_MODULES.length).toBeGreaterThanOrEqual(10);
    expect(Object.keys(DESIGN_SYSTEM_MANIFEST.modules).length).toBe(
      SOURCE_MODULES.length
    );
  });

  it('every discovered module is themeable unless explicitly presentational (no silent generator gap)', () => {
    // Mirrors the generator's PRESENTATIONAL guard: a discovered module that
    // derives zero knobs and is NOT presentational means deriveModule() was
    // never taught about it — that must fail loudly, not ship themeable:false.
    for (const name of SOURCE_MODULES) {
      const mod = DESIGN_SYSTEM_MANIFEST.modules[name];
      if (PRESENTATIONAL.has(name)) {
        expect(
          mod.themeable,
          `${name} is PRESENTATIONAL → expected non-themeable`
        ).toBe(false);
      } else {
        expect(
          mod.themeable,
          `${name} derived zero knobs — teach the generator or add it to PRESENTATIONAL`
        ).toBe(true);
      }
    }
  });

  it('has a numeric schema version', () => {
    expect(typeof DESIGN_SYSTEM_MANIFEST.version).toBe('number');
    expect(DESIGN_SYSTEM_MANIFEST.version).toBeGreaterThan(0);
  });

  describe('per-module shape sanity', () => {
    const modules = Object.values(DESIGN_SYSTEM_MANIFEST.modules);

    it.each(modules.map(m => [m.module, m] as [string, TokenModule]))(
      '%s has well-formed presets, scalars, and color metadata',
      (_name, mod) => {
        expect(Array.isArray(mod.presets)).toBe(true);
        expect(Array.isArray(mod.scalars)).toBe(true);
        expect(Array.isArray(mod.colorTokens)).toBe(true);

        for (const preset of mod.presets) {
          expect(preset.kind).toBe('preset');
          expect(Array.isArray(preset.presets)).toBe(true);
          // Preset knobs always offer a non-empty list of choices.
          expect(preset.presets.length).toBeGreaterThan(0);
          expect(typeof preset.knob).toBe('string');
        }

        for (const scalar of mod.scalars) {
          expect(scalar.kind).toBe('scalar');
          expect(['number', 'enum', 'string']).toContain(scalar.type);
          expect(scalar).toHaveProperty('default');
          // Discriminated union: `allowed` is required on enum knobs,
          // `min`/`max` exist only on numeric knobs.
          if (scalar.type === 'enum') {
            expect(Array.isArray(scalar.allowed)).toBe(true);
            expect(scalar.allowed.length).toBeGreaterThan(0);
          }
          if (scalar.type === 'number' && scalar.min !== undefined) {
            expect(scalar.max ?? -Infinity).toBeGreaterThanOrEqual(scalar.min);
          }
        }

        // themeable is true iff there is at least one settable surface.
        const hasSurface =
          mod.presets.length > 0 ||
          mod.scalars.length > 0 ||
          mod.colorTokens.length > 0;
        expect(mod.themeable).toBe(hasSurface);
      }
    );
  });

  describe('preset-first contract (key modules)', () => {
    it('exposes derived-scale modules as preset knobs', () => {
      for (const name of ['radius', 'shadows', 'borders']) {
        const mod = DESIGN_SYSTEM_MANIFEST.modules[name];
        expect(
          mod.presets.length,
          `${name} should expose a preset knob`
        ).toBeGreaterThan(0);
        expect(mod.colorTokens.length, `${name} should not be per-token`).toBe(
          0
        );
      }
    });

    it('exposes colors as the only per-token-themeable module', () => {
      const colors = DESIGN_SYSTEM_MANIFEST.modules.colors;
      expect(colors.colorTokens.length).toBeGreaterThan(0);
      expect(colors.colorStates.length).toBeGreaterThan(0);
      // Every color token has a name + category; some declare state variants.
      for (const token of colors.colorTokens) {
        expect(typeof token.name).toBe('string');
        expect(typeof token.category).toBe('string');
        expect(typeof token.hasStateVariants).toBe('boolean');
      }
      expect(colors.colorTokens.some(t => t.hasStateVariants)).toBe(true);

      // No other module surfaces color tokens.
      for (const [name, mod] of Object.entries(
        DESIGN_SYSTEM_MANIFEST.modules
      )) {
        if (name === 'colors') {
          continue;
        }
        expect(
          mod.colorTokens.length,
          `${name} must not have color tokens`
        ).toBe(0);
      }
    });

    it('exposes motion intensity + iconography scaleFactor as numeric scalars with ranges', () => {
      const motion = DESIGN_SYSTEM_MANIFEST.modules.motion.scalars.find(
        s => s.knob === 'intensity'
      );
      expect(motion?.type).toBe('number');
      // Narrow on the discriminated union to read numeric-only min/max.
      if (motion?.type === 'number') {
        expect(motion.min).toBeDefined();
        expect(motion.max ?? -Infinity).toBeGreaterThan(motion.min ?? Infinity);
      }

      const icon = DESIGN_SYSTEM_MANIFEST.modules.iconography.scalars.find(
        s => s.knob === 'scaleFactor'
      );
      expect(icon?.type).toBe('number');
      if (icon?.type === 'number') {
        expect(icon.min).toBeDefined();
      }
    });

    it('exposes typography headingScale + fontFamily as enum scalars', () => {
      const scalars = DESIGN_SYSTEM_MANIFEST.modules.typography.scalars;
      const headingScale = scalars.find(s => s.knob === 'headingScale');
      expect(headingScale?.type).toBe('enum');
      if (headingScale?.type === 'enum') {
        expect(headingScale.allowed).toContain('S');
        expect(headingScale.allowed).toContain('XL');
      }
      const fontFamily = scalars.find(s => s.knob === 'fontFamily');
      expect(fontFamily?.type).toBe('enum');
      if (fontFamily?.type === 'enum') {
        expect(fontFamily.allowed.length).toBeGreaterThan(0);
      }
    });

    it('represents presentational-only modules (layout) as non-themeable', () => {
      const layout = DESIGN_SYSTEM_MANIFEST.modules.layout;
      expect(layout.themeable).toBe(false);
      expect(layout.presets.length).toBe(0);
      expect(layout.scalars.length).toBe(0);
      expect(layout.colorTokens.length).toBe(0);
    });
  });

  it('committed manifest matches a fresh in-memory build (drift guard)', () => {
    // Pure comparison — builds the manifest in memory and checks the committed
    // artifact's data matches. No disk write, so it's safe under Vitest's
    // parallel runner. The on-disk *serialization* is additionally guarded in
    // CI by the `sync-manifest` + `git diff --exit-code` step (quality-gates.yml).
    expect(buildManifest(SRC_DIR)).toEqual(DESIGN_SYSTEM_MANIFEST);
  });
});
