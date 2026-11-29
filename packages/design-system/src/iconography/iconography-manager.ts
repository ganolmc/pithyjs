/** @codex
{
  "id": "pithy.design-system.iconography.manager",
  "title": "Iconography Manager",
  "category": "feature"
}
*/

import type {
  IconographyConfig,
  IconographyImportConfig,
  IconographyOptions,
} from './types';

import {
  type IconSizeLevel,
  type IconButtonLevel,
  type IconStrokeLevel,
  type IconographyPreset,
  type IconSizes,
  type IconWeights,
  type IconButtonSizes,
  type IconStrokes,
} from './_generated/tokens';

import { computeEffectiveSize } from './tokens';
import {
  getPresetScaleFactor,
  iconographyCssVars,
  resolveIconographyConfig,
} from './iconography-vars';

/**
 * Iconography Manager - Runtime control for icon sizing tokens
 * @codexApi {"parent":"pithy.design-system.iconography.manager","name":"IconographyManager","stability":"stable","signature":"class IconographyManager"}
 */
export class IconographyManager {
  private preset: IconographyPreset | 'custom';
  private scaleFactor: number;
  private sizes: IconSizes;
  private weights: IconWeights;
  private buttonSizes: IconButtonSizes;
  private strokes: IconStrokes;
  private target: HTMLElement | null;

  constructor(options: IconographyOptions = {}) {
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);

    // Preset/scale-factor/token resolution is shared with the static serializer.
    const resolved = resolveIconographyConfig(options);
    this.preset = resolved.preset;
    this.scaleFactor = resolved.scaleFactor;
    this.sizes = resolved.sizes;
    this.weights = resolved.weights;
    this.buttonSizes = resolved.buttonSizes;
    this.strokes = resolved.strokes;

    this.apply();
  }

  /**
   * Set preset and update tokens
   */
  setPreset(preset: IconographyPreset): void {
    this.preset = preset;
    this.scaleFactor = getPresetScaleFactor(preset);
    this.apply();
  }

  /**
   * Get current preset
   */
  getPreset(): IconographyPreset | 'custom' {
    return this.preset;
  }

  /**
   * Set scale factor
   */
  setScaleFactor(factor: number): void {
    this.scaleFactor = factor;
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get scale factor
   */
  getScaleFactor(): number {
    return this.scaleFactor;
  }

  /**
   * Set individual icon size (base value before scaling)
   */
  setSize(level: IconSizeLevel, px: number): void {
    this.sizes[level] = px;
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get icon size (effective value after scaling)
   */
  getSize(level: IconSizeLevel): number {
    return computeEffectiveSize(this.sizes[level], this.scaleFactor);
  }

  /**
   * Get base icon size (before scaling)
   */
  getBaseSize(level: IconSizeLevel): number {
    return this.sizes[level];
  }

  /**
   * Set icon button container size (base value)
   */
  setButtonSize(level: IconButtonLevel, px: number): void {
    this.buttonSizes[level] = px;
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get icon button size (effective value after scaling)
   */
  getButtonSize(level: IconButtonLevel): number {
    return computeEffectiveSize(this.buttonSizes[level], this.scaleFactor);
  }

  /**
   * Set optical weight for variable fonts
   */
  setWeight(level: IconSizeLevel, weight: number): void {
    this.weights[level] = weight;
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get optical weight
   */
  getWeight(level: IconSizeLevel): number {
    return this.weights[level];
  }

  /**
   * Set stroke width
   */
  setStroke(level: IconStrokeLevel, px: number): void {
    this.strokes[level] = px;
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get stroke width
   */
  getStroke(level: IconStrokeLevel): number {
    return this.strokes[level];
  }

  /**
   * Apply all CSS variables to target element
   */
  apply(): void {
    if (!this.target) return;

    const vars = this.getVariables();
    for (const [name, value] of Object.entries(vars)) {
      this.target.style.setProperty(name, value);
    }
  }

  /**
   * Apply CSS variables to a specific element
   */
  applyToElement(element: HTMLElement): void {
    const vars = this.getVariables();
    for (const [name, value] of Object.entries(vars)) {
      element.style.setProperty(name, value);
    }
  }

  /**
   * Get all CSS variables as an object
   */
  getVariables(): Record<string, string> {
    return iconographyCssVars(this.export());
  }

  /**
   * Export current configuration
   */
  export(): IconographyConfig {
    return {
      preset: this.preset,
      scaleFactor: this.scaleFactor,
      sizes: { ...this.sizes },
      weights: { ...this.weights },
      buttonSizes: { ...this.buttonSizes },
      strokes: { ...this.strokes },
    };
  }

  /**
   * Import configuration
   */
  import(config: IconographyImportConfig): void {
    if (config.preset && config.preset !== 'custom') {
      this.preset = config.preset;
      this.scaleFactor = getPresetScaleFactor(config.preset);
    }
    if (config.scaleFactor !== undefined) {
      this.scaleFactor = config.scaleFactor;
      if (!config.preset) this.preset = 'custom';
    }
    if (config.sizes) {
      this.sizes = { ...this.sizes, ...config.sizes };
    }
    if (config.weights) {
      this.weights = { ...this.weights, ...config.weights };
    }
    if (config.buttonSizes) {
      this.buttonSizes = { ...this.buttonSizes, ...config.buttonSizes };
    }
    if (config.strokes) {
      this.strokes = { ...this.strokes, ...config.strokes };
    }
    this.apply();
  }

  /**
   * Remove all CSS variables from target
   */
  destroy(): void {
    if (!this.target) return;

    const vars = this.getVariables();
    for (const name of Object.keys(vars)) {
      this.target.style.removeProperty(name);
    }
  }
}

// ============================================
// Global Instance Management
// ============================================

let globalManager: IconographyManager | null = null;

/**
 * Initialize iconography with options
 * @codexApi {"parent":"pithy.design-system.iconography.manager","name":"initIconography","stability":"stable","signature":"(options?: IconographyOptions) => IconographyManager"}
 */
export function initIconography(
  options?: IconographyOptions
): IconographyManager {
  if (globalManager) {
    globalManager.destroy();
  }
  globalManager = new IconographyManager(options);
  return globalManager;
}

/**
 * Get the global iconography manager
 * @codexApi {"parent":"pithy.design-system.iconography.manager","name":"getIconographyManager","stability":"stable","signature":"() => IconographyManager | null"}
 */
export function getIconographyManager(): IconographyManager | null {
  return globalManager;
}

/**
 * Destroy the global iconography manager
 * @codexApi {"parent":"pithy.design-system.iconography.manager","name":"destroyIconography","stability":"stable","signature":"() => void"}
 */
export function destroyIconography(): void {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }
}
