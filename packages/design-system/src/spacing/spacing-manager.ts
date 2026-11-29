/** @codex
{
  "id": "pithy.design-system.spacing.manager",
  "title": "Spacing Manager",
  "category": "feature"
}
*/

import type { SpacingDensity, ScalePresetName, SpacingOptions } from './types';
import { type SpacingLevel, SPACING_LEVELS } from './_generated/tokens';
import { formatSpacing, computeBaseSpacing } from './tokens';
import {
  defaultScale,
  densityRatio,
  getScalePreset,
  resolveSpacingState,
  spacingCssVars,
  typedSemanticConfig,
  type SpacingState,
} from './spacing-vars';

// =============================================================================
// Helpers (exported for testing)
// =============================================================================

// Re-exported from the shared builder so `spacing-vars.ts` stays the one place
// the default scale and semantic map are read out of the generated tokens.
export { defaultScale, typedSemanticConfig };

/**
 * SpacingManager - Runtime control for the fluid spacing system
 *
 * Provides APIs for:
 * - Density preset switching (compact/comfortable/spacious)
 * - CSS variable generation and application
 * - Computed spacing values with density applied
 */
export class SpacingManager {
  /**
   * Resolved, DOM-free state — the exact object the static serializer builds
   * from the same options via `resolveSpacingState()`.
   */
  private state: SpacingState;
  private target: HTMLElement | null = null;

  constructor(options: SpacingOptions = {}) {
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);

    // Density/scale/semantics resolution is shared with the static serializer.
    this.state = resolveSpacingState(options);

    this.apply();
  }

  /**
   * Apply all CSS variables to the target element
   */
  private apply(): void {
    if (!this.target) return;

    const vars = this.getVariables();

    for (const [name, value] of Object.entries(vars)) {
      this.target.style.setProperty(name, value);
    }

    // Set data attribute for CSS-only preset selection
    this.target.setAttribute('data-spacing', this.state.density);
  }

  // ==================== Density API ====================

  /**
   * Set density preset
   * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"setDensity","stability":"stable","signature":"(density: SpacingDensity) => void"}
   */
  setDensity(density: SpacingDensity): void {
    this.state.density = density;
    this.apply();
  }

  /**
   * Set the spacing scale preset (the step ratio: geometric / golden / moderate).
   * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"setScale","stability":"stable","signature":"(preset: ScalePresetName) => void"}
   */
  setScale(preset: ScalePresetName): void {
    const next = getScalePreset(preset);
    if (!next) return;
    this.state.scale = next;
    this.apply();
  }

  /**
   * Get current density preset
   * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"getDensity","stability":"stable","signature":"() => SpacingDensity"}
   */
  getDensity(): SpacingDensity {
    return this.state.density;
  }

  // ==================== Token Access API ====================

  /**
   * Get computed spacing value for a level (with current density applied)
   * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"getSpacing","stability":"stable","signature":"(level: SpacingLevel) => string"}
   */
  getSpacing(level: SpacingLevel): string {
    const base = computeBaseSpacing(level, this.state.scale);
    const adjusted = base * densityRatio(this.state.density);
    return formatSpacing(adjusted);
  }

  /**
   * Get all CSS variables as an object
   * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"getVariables","stability":"stable","signature":"() => Record<string, string>"}
   */
  getVariables(): Record<string, string> {
    return spacingCssVars(this.state);
  }

  // ==================== Lifecycle API ====================

  /**
   * Get the target element
   * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"getTarget","stability":"stable","signature":"() => HTMLElement | null"}
   */
  getTarget(): HTMLElement | null {
    return this.target;
  }

  /**
   * Destroy the manager and clean up CSS variables
   * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"destroy","stability":"stable","signature":"() => void"}
   */
  destroy(): void {
    if (this.target) {
      // Remove all CSS variables we set
      const vars = this.getVariables();
      for (const name of Object.keys(vars)) {
        this.target.style.removeProperty(name);
      }

      // Remove intermediate variables (--space-*-base, --space-*-min, --space-*-max, --space-*-fluid)
      for (const level of SPACING_LEVELS) {
        this.target.style.removeProperty(`--space-${level}-base`);
        this.target.style.removeProperty(`--space-${level}-min`);
        this.target.style.removeProperty(`--space-${level}-max`);
        this.target.style.removeProperty(`--space-${level}-fluid`);
      }

      // Remove data attribute
      this.target.removeAttribute('data-spacing');
    }

    this.target = null;
  }
}

// ==================== Global Instance ====================

let globalManager: SpacingManager | null = null;

/**
 * Initialize the spacing system with optional configuration
 * Creates a global SpacingManager instance
 * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"initSpacing","stability":"stable","signature":"(options?: SpacingOptions) => SpacingManager"}
 */
export function initSpacing(options?: SpacingOptions): SpacingManager {
  // Destroy previous manager if it exists
  if (globalManager) {
    globalManager.destroy();
  }
  globalManager = new SpacingManager(options);
  return globalManager;
}

/**
 * Get the global SpacingManager instance
 * Returns null if initSpacing() has not been called
 * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"getSpacingManager","stability":"stable","signature":"() => SpacingManager | null"}
 */
export function getSpacingManager(): SpacingManager | null {
  return globalManager;
}

/**
 * Destroy the global SpacingManager instance and clean up
 * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"destroySpacing","stability":"stable","signature":"() => void"}
 */
export function destroySpacing(): void {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }
}

// ==================== Element-Level Density ====================

/**
 * Apply a density ratio to a specific element.
 *
 * CSS custom properties inherit as raw, unevaluated token sequences.
 * `var()` references are resolved lazily at use-time in the consuming
 * element's cascade context, so setting `--space-density-ratio` on a
 * child is typically enough for inherited `--space-*` clamp() expressions
 * to re-evaluate with the local ratio.
 *
 * This helper both sets `--space-density-ratio` AND re-declares the
 * `--space-*` tokens on the target element. Re-copying the tokens is a
 * defensive measure (e.g. against future `@property` registration or
 * different token definition strategies) to ensure the element's scope
 * always has the correct, re-evaluatable formula.
 *
 * @codexApi {"parent":"pithy.design-system.spacing.manager","name":"applyElementDensity","stability":"stable","signature":"(el: HTMLElement, ratio: number) => void"}
 */
export function applyElementDensity(el: HTMLElement, ratio: number): void {
  el.style.setProperty('--space-density-ratio', String(ratio));

  const root =
    typeof document !== 'undefined' ? document.documentElement : null;
  if (!root) return;
  const rootStyles = getComputedStyle(root);
  for (const level of SPACING_LEVELS) {
    const token = rootStyles.getPropertyValue(`--space-${level}`).trim();
    if (token) el.style.setProperty(`--space-${level}`, token);
  }
}
