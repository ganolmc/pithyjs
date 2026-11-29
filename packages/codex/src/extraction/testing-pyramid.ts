/**
 * @codex
 * {
 *   "id": "pithy.codex.testing-pyramid",
 *   "title": "Testing Pyramid",
 *   "category": "feature"
 * }
 *
 * Provides category-based testing defaults and risk-level modifiers
 * for the codex testing pyramid system. Resolves per-entry testing
 * requirements by merging annotation overrides with category defaults
 * and applying risk adjustments.
 */

import type { TestLevel, TestingRequirements, RiskLevel } from './types.js';

// ── Category Defaults ───────────────────────────────────────────

/** Category-based default testing requirements per the implementation plan. */
const CATEGORY_DEFAULTS: Record<string, TestingRequirements> = {
  directive: {
    unit: { required: true, coverage: 90 },
    integration: { required: true, coverage: 80 },
    e2e: { required: false },
  },
  feature: {
    unit: { required: true, coverage: 85 },
    integration: { required: true, coverage: 70 },
    e2e: { required: false },
  },
  runtime: {
    unit: { required: true, coverage: 90 },
    integration: { required: true, coverage: 80 },
    e2e: { required: true },
  },
  compiler: {
    unit: { required: true, coverage: 95 },
    integration: { required: true, coverage: 70 },
    e2e: { required: false },
  },
  plugin: {
    unit: { required: true, coverage: 70 },
    integration: { required: true, coverage: 85 },
    e2e: { required: true },
  },
  // Type-only modules have no runtime behavior to test
  types: {},
};

// ── Risk Modifiers ──────────────────────────────────────────────

interface RiskModifier {
  unitDelta: number;
  integrationDelta: number;
  e2eRequired: boolean;
}

const RISK_MODIFIERS: Record<string, RiskModifier> = {
  critical: { unitDelta: 5, integrationDelta: 10, e2eRequired: true },
  high: { unitDelta: 0, integrationDelta: 5, e2eRequired: false },
  medium: { unitDelta: -5, integrationDelta: 0, e2eRequired: false },
  low: { unitDelta: -10, integrationDelta: -10, e2eRequired: false },
};

// ── Public API ──────────────────────────────────────────────────

/**
 * Get the default testing requirements for a given codex category.
 * Returns feature defaults for unknown categories.
 * Returns a fresh copy — callers may mutate freely.
 *
 * @codexApi {"parent":"pithy.codex.testing-pyramid","name":"getTestingDefaults","stability":"stable","signature":"(category: string) => TestingRequirements"}
 */
export function getTestingDefaults(category: string): TestingRequirements {
  const defaults = CATEGORY_DEFAULTS[category] ?? CATEGORY_DEFAULTS.feature;
  return structuredClone(defaults);
}

/**
 * Apply risk-level modifiers to testing requirements.
 * Returns a new object — does not mutate the input.
 *
 * @codexApi {"parent":"pithy.codex.testing-pyramid","name":"applyRiskModifiers","stability":"stable","signature":"(base: TestingRequirements, risk: RiskLevel | undefined) => TestingRequirements"}
 */
export function applyRiskModifiers(
  base: TestingRequirements,
  risk: RiskLevel | undefined
): TestingRequirements {
  if (!risk) return structuredClone(base);

  const modifier = RISK_MODIFIERS[risk];
  if (!modifier) return structuredClone(base);

  const result: TestingRequirements = {};

  if (base.unit) {
    result.unit = {
      ...base.unit,
      coverage:
        base.unit.coverage !== undefined
          ? clamp(base.unit.coverage + modifier.unitDelta, 0, 100)
          : undefined,
    };
  }

  if (base.integration) {
    result.integration = {
      ...base.integration,
      coverage:
        base.integration.coverage !== undefined
          ? clamp(base.integration.coverage + modifier.integrationDelta, 0, 100)
          : undefined,
    };
  }

  if (base.e2e) {
    result.e2e = {
      ...base.e2e,
      required: modifier.e2eRequired || (base.e2e.required ?? false),
    };
  }

  return result;
}

/**
 * Resolve the final testing requirements for a codex entry.
 * Merges annotation overrides with category defaults and applies risk modifiers.
 *
 * @codexApi {"parent":"pithy.codex.testing-pyramid","name":"resolveTestingRequirements","stability":"stable","signature":"(category: string, risk?: RiskLevel, override?: TestingRequirements) => TestingRequirements"}
 */
export function resolveTestingRequirements(
  category: string,
  risk?: RiskLevel,
  override?: TestingRequirements
): TestingRequirements {
  const defaults = getTestingDefaults(category);

  // Deep-merge: override fields take precedence per-level,
  // but unspecified fields within a level retain category defaults
  const merged: TestingRequirements = {
    unit: mergeTestLevel(defaults.unit, override?.unit),
    integration: mergeTestLevel(defaults.integration, override?.integration),
    e2e: mergeTestLevel(defaults.e2e, override?.e2e),
  };

  // Clean up undefined levels (for "types" category)
  if (merged.unit === undefined) delete merged.unit;
  if (merged.integration === undefined) delete merged.integration;
  if (merged.e2e === undefined) delete merged.e2e;

  return applyRiskModifiers(merged, risk);
}

/**
 * Compute human-readable testing status from requirements.
 * Returns "Complete" if all required levels are covered,
 * "N/A" if no levels are defined, or "Missing X, Y" listing uncovered levels.
 *
 * @codexApi {"parent":"pithy.codex.testing-pyramid","name":"computeTestingStatus","stability":"stable","signature":"(reqs: TestingRequirements) => string"}
 */
export function computeTestingStatus(reqs: TestingRequirements): string {
  const levels: Array<[string, TestLevel | undefined]> = [
    ['unit', reqs.unit],
    ['integration', reqs.integration],
    ['e2e', reqs.e2e],
  ];

  const defined = levels.filter(([, level]) => level !== undefined);
  if (defined.length === 0) return 'N/A';

  const missing = defined
    .filter(([, level]) => level!.required && !level!.covered)
    .map(([name]) => name);

  return missing.length === 0 ? 'Complete' : `Missing ${missing.join(', ')}`;
}

// ── Internal Helpers ────────────────────────────────────────────

/**
 * Deep-merge a test level override onto a default.
 * Returns undefined if both are undefined (e.g. "types" category).
 * Override fields win; unspecified fields retain defaults so that
 * partial overrides (e.g. `{ covered: true }`) don't drop `required`.
 */
function mergeTestLevel(
  base: TestLevel | undefined,
  override: TestLevel | undefined
): TestLevel | undefined {
  if (!base && !override) return undefined;
  if (!override) return base;
  if (!base) return override;
  return { ...base, ...override };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
