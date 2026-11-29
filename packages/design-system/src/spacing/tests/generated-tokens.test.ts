import { describe, expect, it } from 'vitest';
import {
  defaultScale,
  typedSemanticConfig as defaultSemanticConfig,
} from '../spacing-manager';
import {
  densityPresets,
  DEFAULT_DENSITY,
  type SpacingLevel,
} from '../_generated/tokens';
import { computeBaseSpacing } from '../tokens';
import type { SpacingDensity } from '../types';

describe('Generated Spacing Tokens', () => {
  describe('densityPresets', () => {
    // @codex:example pithy.design-system.spacing
    it('has three density presets', () => {
      expect(densityPresets.compact).toBeDefined();
      expect(densityPresets.comfortable).toBeDefined();
      expect(densityPresets.spacious).toBeDefined();
    });

    it('compact has ratio less than 1', () => {
      expect(densityPresets.compact.ratio).toBe(0.9);
      expect(densityPresets.compact.ratio).toBeLessThan(1);
    });

    it('comfortable has ratio of 1 (default)', () => {
      expect(densityPresets.comfortable.ratio).toBe(1.0);
    });

    it('spacious has ratio greater than 1', () => {
      expect(densityPresets.spacious.ratio).toBe(1.25);
      expect(densityPresets.spacious.ratio).toBeGreaterThan(1);
    });

    it('all presets have description', () => {
      expect(densityPresets.compact.description).toBeDefined();
      expect(densityPresets.comfortable.description).toBeDefined();
      expect(densityPresets.spacious.description).toBeDefined();
    });

    it('ratios are ordered from compact to spacious', () => {
      expect(densityPresets.compact.ratio).toBeLessThan(
        densityPresets.comfortable.ratio
      );
      expect(densityPresets.comfortable.ratio).toBeLessThan(
        densityPresets.spacious.ratio
      );
    });

    it('all presets have required properties', () => {
      const densities: SpacingDensity[] = [
        'compact',
        'comfortable',
        'spacious',
      ];

      for (const density of densities) {
        expect(densityPresets[density]).toHaveProperty('ratio');
        expect(densityPresets[density]).toHaveProperty('description');
        expect(typeof densityPresets[density].ratio).toBe('number');
        expect(typeof densityPresets[density].description).toBe('string');
      }
    });
  });

  describe('defaultScale', () => {
    it('has standard doubling scale values', () => {
      expect(defaultScale.baseSpace).toBe(0.25);
      expect(defaultScale.scaleFactor).toBe(2.0);
    });

    it('has clamp ratio bounds', () => {
      expect(defaultScale.minClampRatio).toBe(0.75);
      expect(defaultScale.maxClampRatio).toBe(1.5);
    });

    it('has fluid factor', () => {
      expect(defaultScale.fluidFactor).toBeDefined();
      expect(typeof defaultScale.fluidFactor).toBe('number');
    });

    it('produces expected spacing values', () => {
      expect(computeBaseSpacing('xs', defaultScale)).toBe(0.25);
      expect(computeBaseSpacing('sm', defaultScale)).toBe(0.5);
      expect(computeBaseSpacing('md', defaultScale)).toBe(1);
      expect(computeBaseSpacing('lg', defaultScale)).toBe(2);
      expect(computeBaseSpacing('xl', defaultScale)).toBe(4);
    });

    it('has required properties', () => {
      expect(defaultScale).toHaveProperty('baseSpace');
      expect(defaultScale).toHaveProperty('scaleFactor');
      expect(defaultScale).toHaveProperty('minClampRatio');
      expect(defaultScale).toHaveProperty('maxClampRatio');
      expect(defaultScale).toHaveProperty('fluidFactor');
    });
  });

  describe('defaultSemanticConfig', () => {
    it('has all semantic tokens', () => {
      expect(defaultSemanticConfig.inline).toBeDefined();
      expect(defaultSemanticConfig.stack).toBeDefined();
      expect(defaultSemanticConfig.inset).toBeDefined();
      expect(defaultSemanticConfig.squish).toBeDefined();
      expect(defaultSemanticConfig.stretch).toBeDefined();
      expect(defaultSemanticConfig.gutter).toBeDefined();
      expect(defaultSemanticConfig.section).toBeDefined();
    });

    it('inline uses small spacing', () => {
      expect(defaultSemanticConfig.inline.horizontal).toBe('sm');
    });

    it('stack uses medium spacing', () => {
      expect(defaultSemanticConfig.stack.vertical).toBe('md');
    });

    it('inset uses equal spacing (tighter than stack)', () => {
      expect(defaultSemanticConfig.inset.horizontal).toBe('sm');
      expect(defaultSemanticConfig.inset.vertical).toBe('sm');
    });

    it('squish has less vertical than horizontal', () => {
      const squish = defaultSemanticConfig.squish;
      const levels: SpacingLevel[] = ['xs', 'sm', 'md', 'lg', 'xl'];
      const vIndex = levels.indexOf(squish.vertical);
      const hIndex = levels.indexOf(squish.horizontal);

      expect(vIndex).toBeLessThan(hIndex);
    });

    it('stretch has more vertical than horizontal', () => {
      const stretch = defaultSemanticConfig.stretch;
      const levels: SpacingLevel[] = ['xs', 'sm', 'md', 'lg', 'xl'];
      const vIndex = levels.indexOf(stretch.vertical);
      const hIndex = levels.indexOf(stretch.horizontal);

      expect(vIndex).toBeGreaterThan(hIndex);
    });

    it('gutter uses large spacing', () => {
      expect(defaultSemanticConfig.gutter.horizontal).toBe('lg');
    });

    it('section uses extra large spacing', () => {
      expect(defaultSemanticConfig.section.vertical).toBe('xl');
    });

    it('all tokens have horizontal and vertical', () => {
      const semantics = [
        'inline',
        'stack',
        'inset',
        'squish',
        'stretch',
        'gutter',
        'section',
      ] as const;

      for (const semantic of semantics) {
        expect(defaultSemanticConfig[semantic]).toHaveProperty('horizontal');
        expect(defaultSemanticConfig[semantic]).toHaveProperty('vertical');
      }
    });

    it('all token values are valid spacing levels', () => {
      const validLevels: SpacingLevel[] = ['xs', 'sm', 'md', 'lg', 'xl'];

      for (const config of Object.values(defaultSemanticConfig)) {
        expect(validLevels).toContain(config.horizontal);
        expect(validLevels).toContain(config.vertical);
      }
    });
  });

  describe('DEFAULT_DENSITY', () => {
    it('is comfortable', () => {
      expect(DEFAULT_DENSITY).toBe('comfortable');
    });

    it('exists as a valid density preset', () => {
      expect(densityPresets[DEFAULT_DENSITY]).toBeDefined();
    });

    it('has ratio of 1.0', () => {
      expect(densityPresets[DEFAULT_DENSITY].ratio).toBe(1.0);
    });
  });

  describe('computed values for density presets', () => {
    it('compact reduces spacing by 10%', () => {
      const base = computeBaseSpacing('md', defaultScale);
      const adjusted = base * densityPresets.compact.ratio;

      expect(adjusted).toBe(0.9);
    });

    it('comfortable keeps spacing at 100%', () => {
      const base = computeBaseSpacing('md', defaultScale);
      const adjusted = base * densityPresets.comfortable.ratio;

      expect(adjusted).toBe(1.0);
    });

    it('spacious increases spacing by 25%', () => {
      const base = computeBaseSpacing('md', defaultScale);
      const adjusted = base * densityPresets.spacious.ratio;

      expect(adjusted).toBe(1.25);
    });

    it('density affects all levels proportionally', () => {
      const levels: SpacingLevel[] = ['xs', 'sm', 'md', 'lg', 'xl'];

      for (const level of levels) {
        const base = computeBaseSpacing(level, defaultScale);
        const compact = base * densityPresets.compact.ratio;
        const spacious = base * densityPresets.spacious.ratio;

        expect(compact).toBeLessThan(base);
        expect(spacious).toBeGreaterThan(base);
      }
    });
  });
});
