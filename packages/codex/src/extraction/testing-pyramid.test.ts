import { describe, it, expect } from 'vitest';
import {
  getTestingDefaults,
  applyRiskModifiers,
  resolveTestingRequirements,
  computeTestingStatus,
} from './testing-pyramid.js';
import type { TestingRequirements, RiskLevel } from './types.js';

// ── getTestingDefaults ──────────────────────────────────────────

// @codex:example pithy.codex.testing-pyramid
describe('getTestingDefaults', () => {
  it('returns directive defaults', () => {
    const defaults = getTestingDefaults('directive');
    expect(defaults.unit).toEqual({ required: true, coverage: 90 });
    expect(defaults.integration).toEqual({ required: true, coverage: 80 });
    expect(defaults.e2e).toEqual({ required: false });
  });

  it('returns feature defaults', () => {
    const defaults = getTestingDefaults('feature');
    expect(defaults.unit).toEqual({ required: true, coverage: 85 });
    expect(defaults.integration).toEqual({ required: true, coverage: 70 });
    expect(defaults.e2e).toEqual({ required: false });
  });

  it('returns runtime defaults', () => {
    const defaults = getTestingDefaults('runtime');
    expect(defaults.unit).toEqual({ required: true, coverage: 90 });
    expect(defaults.integration).toEqual({ required: true, coverage: 80 });
    expect(defaults.e2e).toEqual({ required: true });
  });

  it('returns compiler defaults', () => {
    const defaults = getTestingDefaults('compiler');
    expect(defaults.unit).toEqual({ required: true, coverage: 95 });
    expect(defaults.integration).toEqual({ required: true, coverage: 70 });
    expect(defaults.e2e).toEqual({ required: false });
  });

  it('returns plugin defaults', () => {
    const defaults = getTestingDefaults('plugin');
    expect(defaults.unit).toEqual({ required: true, coverage: 70 });
    expect(defaults.integration).toEqual({ required: true, coverage: 85 });
    expect(defaults.e2e).toEqual({ required: true });
  });

  it('returns empty requirements for types category', () => {
    const defaults = getTestingDefaults('types');
    expect(defaults.unit).toBeUndefined();
    expect(defaults.integration).toBeUndefined();
    expect(defaults.e2e).toBeUndefined();
  });

  it('returns feature defaults for unknown category', () => {
    const defaults = getTestingDefaults('unknown-category');
    expect(defaults).toEqual(getTestingDefaults('feature'));
  });

  it("returns independent copies (mutations don't affect defaults)", () => {
    const first = getTestingDefaults('feature');
    first.unit!.coverage = 999;
    const second = getTestingDefaults('feature');
    expect(second.unit!.coverage).toBe(85);
  });
});

// ── applyRiskModifiers ──────────────────────────────────────────

// @codex:example pithy.codex.testing-pyramid
describe('applyRiskModifiers', () => {
  it('applies critical risk modifiers', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
      integration: { required: true, coverage: 70 },
      e2e: { required: false },
    };

    const result = applyRiskModifiers(base, 'critical');
    expect(result.unit!.coverage).toBe(90); // +5
    expect(result.integration!.coverage).toBe(80); // +10
    expect(result.e2e!.required).toBe(true); // Required
  });

  it('applies high risk modifiers', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
      integration: { required: true, coverage: 70 },
      e2e: { required: false },
    };

    const result = applyRiskModifiers(base, 'high');
    expect(result.unit!.coverage).toBe(85); // +0
    expect(result.integration!.coverage).toBe(75); // +5
    expect(result.e2e!.required).toBe(false); // Unchanged
  });

  it('applies medium risk modifiers', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
      integration: { required: true, coverage: 70 },
      e2e: { required: false },
    };

    const result = applyRiskModifiers(base, 'medium');
    expect(result.unit!.coverage).toBe(80); // -5
    expect(result.integration!.coverage).toBe(70); // +0
    expect(result.e2e!.required).toBe(false);
  });

  it('applies low risk modifiers', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
      integration: { required: true, coverage: 70 },
      e2e: { required: false },
    };

    const result = applyRiskModifiers(base, 'low');
    expect(result.unit!.coverage).toBe(75); // -10
    expect(result.integration!.coverage).toBe(60); // -10
    expect(result.e2e!.required).toBe(false);
  });

  it('does not modify base object (returns new object)', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
      integration: { required: true, coverage: 70 },
      e2e: { required: false },
    };
    const original = JSON.parse(JSON.stringify(base));

    applyRiskModifiers(base, 'critical');
    expect(base).toEqual(original);
  });

  it('handles undefined test levels gracefully', () => {
    const base: TestingRequirements = {};
    const result = applyRiskModifiers(base, 'critical');
    expect(result).toEqual({});
  });

  it('clamps coverage to minimum 0', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 5 },
    };
    const result = applyRiskModifiers(base, 'low');
    expect(result.unit!.coverage).toBe(0);
  });

  it('clamps coverage to maximum 100', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 98 },
    };
    const result = applyRiskModifiers(base, 'critical');
    expect(result.unit!.coverage).toBe(100);
  });

  it('returns base unchanged when no risk level provided', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
    };
    const result = applyRiskModifiers(base, undefined);
    expect(result).toEqual(base);
  });

  it('returns a deep copy when no risk level provided (no shared references)', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
    };
    const result = applyRiskModifiers(base, undefined);
    result.unit!.coverage = 999;
    expect(base.unit!.coverage).toBe(85);
  });

  it('returns clone for unknown risk string (fallback path)', () => {
    const base: TestingRequirements = {
      unit: { required: true, coverage: 85 },
    };
    const result = applyRiskModifiers(base, 'unknown' as RiskLevel);
    expect(result).toEqual(base);
    // Verify it's a clone, not the same object
    result.unit!.coverage = 999;
    expect(base.unit!.coverage).toBe(85);
  });

  it('handles level with coverage undefined', () => {
    const base: TestingRequirements = {
      unit: { required: true },
    };
    const result = applyRiskModifiers(base, 'critical');
    expect(result.unit!.required).toBe(true);
    expect(result.unit!.coverage).toBeUndefined();
  });

  it('handles e2e-only base with critical risk', () => {
    const base: TestingRequirements = {
      e2e: { required: false },
    };
    const result = applyRiskModifiers(base, 'critical');
    expect(result.e2e!.required).toBe(true);
    expect(result.unit).toBeUndefined();
    expect(result.integration).toBeUndefined();
  });
});

// ── resolveTestingRequirements ──────────────────────────────────

// @codex:example pithy.codex.testing-pyramid
describe('resolveTestingRequirements', () => {
  it('uses category defaults when no annotation testing exists', () => {
    const result = resolveTestingRequirements('feature');
    expect(result.unit).toBeDefined();
    expect(result.unit!.required).toBe(true);
    expect(result.unit!.coverage).toBe(85);
  });

  it('applies risk modifier on top of category defaults', () => {
    const result = resolveTestingRequirements('feature', 'critical');
    expect(result.unit!.coverage).toBe(90); // 85 + 5
    expect(result.integration!.coverage).toBe(80); // 70 + 10
    expect(result.e2e!.required).toBe(true);
  });

  it('annotation testing overrides defaults', () => {
    const override: TestingRequirements = {
      unit: { required: true, coverage: 100 },
    };
    const result = resolveTestingRequirements('feature', undefined, override);
    expect(result.unit!.coverage).toBe(100);
    // Non-overridden levels use defaults
    expect(result.integration).toBeDefined();
    expect(result.integration!.coverage).toBe(70);
  });

  it('annotation testing with risk modifier', () => {
    const override: TestingRequirements = {
      unit: { required: true, coverage: 80 },
    };
    const result = resolveTestingRequirements('feature', 'high', override);
    // Override unit is used as base, then risk applied: 80 + 0 = 80
    expect(result.unit!.coverage).toBe(80);
    // Integration from defaults + risk: 70 + 5 = 75
    expect(result.integration!.coverage).toBe(75);
  });

  it('returns empty requirements for types category', () => {
    const result = resolveTestingRequirements('types');
    expect(result.unit).toBeUndefined();
    expect(result.integration).toBeUndefined();
    expect(result.e2e).toBeUndefined();
  });

  it('full override replaces all levels', () => {
    const override: TestingRequirements = {
      unit: { required: true, coverage: 100 },
      integration: { required: false, coverage: 50 },
      e2e: { required: true },
    };
    const result = resolveTestingRequirements('feature', undefined, override);
    expect(result.unit!.coverage).toBe(100);
    expect(result.integration!.coverage).toBe(50);
    expect(result.integration!.required).toBe(false);
    expect(result.e2e!.required).toBe(true);
  });

  it('unknown category with risk modifier uses feature fallback', () => {
    const result = resolveTestingRequirements('unknown', 'critical');
    // feature defaults: unit 85, integration 70, e2e false
    // critical: +5 unit, +10 integration, e2e required
    expect(result.unit!.coverage).toBe(90);
    expect(result.integration!.coverage).toBe(80);
    expect(result.e2e!.required).toBe(true);
  });

  it('deep-merges partial override so defaults are preserved', () => {
    // Override only sets covered/file, should retain required/coverage from defaults
    const override: TestingRequirements = {
      unit: { required: true, covered: true, file: 'signal.test.ts' },
    };
    const result = resolveTestingRequirements('feature', undefined, override);
    // Default feature unit: required=true, coverage=85
    expect(result.unit!.required).toBe(true);
    expect(result.unit!.covered).toBe(true);
    expect(result.unit!.file).toBe('signal.test.ts');
    expect(result.unit!.coverage).toBe(85); // retained from defaults
    // Integration should still have defaults
    expect(result.integration!.required).toBe(true);
    expect(result.integration!.coverage).toBe(70);
  });
});

// ── computeTestingStatus ────────────────────────────────────────

// @codex:example pithy.codex.testing-pyramid
describe('computeTestingStatus', () => {
  it("returns 'Complete' when all required levels are covered", () => {
    const reqs: TestingRequirements = {
      unit: { required: true, covered: true },
      integration: { required: true, covered: true },
      e2e: { required: false },
    };
    expect(computeTestingStatus(reqs)).toBe('Complete');
  });

  it("returns 'Missing unit' when unit is required but not covered", () => {
    const reqs: TestingRequirements = {
      unit: { required: true, covered: false },
      integration: { required: true, covered: true },
      e2e: { required: false },
    };
    expect(computeTestingStatus(reqs)).toBe('Missing unit');
  });

  it("returns 'Missing integration' when integration is required but not covered", () => {
    const reqs: TestingRequirements = {
      unit: { required: true, covered: true },
      integration: { required: true, covered: false },
      e2e: { required: false },
    };
    expect(computeTestingStatus(reqs)).toBe('Missing integration');
  });

  it("returns 'Missing e2e' when e2e is required but not covered", () => {
    const reqs: TestingRequirements = {
      unit: { required: true, covered: true },
      integration: { required: true, covered: true },
      e2e: { required: true, covered: false },
    };
    expect(computeTestingStatus(reqs)).toBe('Missing e2e');
  });

  it('lists multiple missing levels', () => {
    const reqs: TestingRequirements = {
      unit: { required: true, covered: false },
      integration: { required: true, covered: false },
      e2e: { required: false },
    };
    const status = computeTestingStatus(reqs);
    expect(status).toContain('unit');
    expect(status).toContain('integration');
  });

  it("returns 'N/A' when no levels are defined", () => {
    const reqs: TestingRequirements = {};
    expect(computeTestingStatus(reqs)).toBe('N/A');
  });

  it("returns 'Complete' when required levels are covered and e2e is optional", () => {
    const reqs: TestingRequirements = {
      unit: { required: true, covered: true },
      e2e: { required: false, covered: false },
    };
    expect(computeTestingStatus(reqs)).toBe('Complete');
  });

  it('lists all three levels when all missing', () => {
    const reqs: TestingRequirements = {
      unit: { required: true, covered: false },
      integration: { required: true, covered: false },
      e2e: { required: true, covered: false },
    };
    expect(computeTestingStatus(reqs)).toBe('Missing unit, integration, e2e');
  });

  it('ignores levels with required: false even when not covered', () => {
    const reqs: TestingRequirements = {
      unit: { required: false, covered: false },
      integration: { required: false, covered: false },
    };
    expect(computeTestingStatus(reqs)).toBe('Complete');
  });
});
