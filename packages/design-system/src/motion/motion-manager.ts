/** @codex
{
  "id": "pithy.design-system.motion.motion-manager",
  "title": "Motion Manager",
  "category": "runtime"
}
*/

import type { MotionConfig, MotionOptions } from './types';
import {
  defaultDurations,
  defaultEasings,
  defaultDistances,
  defaultScales,
  DEFAULT_PRESET,
  type DurationLevel,
  type EasingName,
  type MagnitudeLevel,
  type MotionPreset,
  type DurationTokens,
  type EasingTokens,
  type DistanceTokens,
  type ScaleTokens,
} from './_generated/tokens';
import {
  getPresetConfig,
  isValidPreset,
  motionCssVars,
  resolveMotionConfig,
} from './motion-vars';
import { injectKeyframes, removeKeyframes } from './keyframes';

/**
 * Runtime motion management class.
 * Handles preset switching, intensity control, and CSS variable synchronization.
 * Respects `prefers-reduced-motion` by default.
 *
 * @example
 * const manager = new MotionManager({ preset: 'snappy' });
 * manager.setPreset('calm');
 * manager.setIntensity(0.8);
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-manager","name":"MotionManager","stability":"stable","signature":"class MotionManager"} */
export class MotionManager {
  private preset: MotionPreset | 'custom' = DEFAULT_PRESET;
  private intensity: number = 1.0;
  private durations: DurationTokens;
  private easings: EasingTokens;
  private distances: DistanceTokens;
  private scales: ScaleTokens;
  private target: HTMLElement | null = null;
  private respectReduced: boolean = true;
  private reducedMotionQuery: MediaQueryList | null = null;
  private reducedMotionHandler: (() => void) | null = null;
  private intensityListeners: Set<(intensity: number) => void> = new Set();

  constructor(options: MotionOptions = {}) {
    // Store target (may be null in SSR)
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);

    // Preset/intensity/token resolution is shared with the static serializer.
    const resolved = resolveMotionConfig(options);
    this.preset = resolved.preset;
    this.intensity = resolved.intensity;
    this.durations = resolved.durations;
    this.easings = resolved.easings;
    this.distances = resolved.distances;
    this.scales = resolved.scales;

    // Setup reduced motion listener
    this.respectReduced = options.respectReducedMotion ?? true;
    if (this.respectReduced && typeof window !== 'undefined') {
      this.setupReducedMotionListener();
    }

    // Inject keyframes and apply CSS variables
    if (typeof document !== 'undefined') {
      injectKeyframes();
    }
    this.apply();
  }

  /**
   * Setup listener for prefers-reduced-motion media query
   */
  private setupReducedMotionListener(): void {
    this.reducedMotionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    );

    this.reducedMotionHandler = () => {
      if (this.reducedMotionQuery?.matches) {
        // User prefers reduced motion - set intensity to 0
        this.setIntensity(0);
      } else {
        // Restore to preset default
        const config = getPresetConfig(
          this.preset === 'custom' ? DEFAULT_PRESET : this.preset
        );
        this.setIntensity(config.intensity);
      }
    };

    // Check initial state
    if (this.reducedMotionQuery.matches) {
      this.intensity = 0;
    }

    // Listen for changes
    this.reducedMotionQuery.addEventListener(
      'change',
      this.reducedMotionHandler
    );
  }

  /**
   * Build the current configuration object
   */
  private buildConfig(): MotionConfig {
    return {
      preset: this.preset,
      intensity: this.intensity,
      durations: { ...this.durations },
      easings: { ...this.easings },
      distances: { ...this.distances },
      scales: { ...this.scales },
    };
  }

  /**
   * Apply current state to DOM
   */
  private apply(): void {
    if (!this.target) return;

    const vars = this.getVariables();

    for (const [name, value] of Object.entries(vars)) {
      this.target.style.setProperty(name, value);
    }
  }

  // ==================== Public API ====================

  /**
   * Set a motion preset
   *
   * @param preset - Preset name
   *
   * @example
   * manager.setPreset('snappy');
   */
  setPreset(preset: MotionPreset): void {
    if (!isValidPreset(preset)) return;

    this.preset = preset;
    const config = getPresetConfig(preset);
    this.intensity = config.intensity;
    if (config.durations) {
      this.durations = { ...defaultDurations, ...config.durations };
    }
    this.apply();
    this.notifyIntensityListeners();
  }

  /**
   * Get the current preset name
   *
   * @returns Current preset or 'custom' if manually configured
   */
  getPreset(): MotionPreset | 'custom' {
    return this.preset;
  }

  /**
   * Set the intensity multiplier
   * Values: 0 = no motion, 1 = default, >1 = slower
   *
   * @param intensity - Intensity value (0 to ~2)
   *
   * @example
   * manager.setIntensity(0.7); // snappier
   * manager.setIntensity(1.2); // calmer
   */
  setIntensity(intensity: number): void {
    const clamped = Math.max(0, intensity);
    if (this.intensity === clamped) return;

    this.intensity = clamped;
    if (this.preset !== 'custom') {
      // Check if intensity still matches preset
      const presetIntensity = getPresetConfig(this.preset).intensity;
      if (this.intensity !== presetIntensity) {
        this.preset = 'custom';
      }
    }
    this.apply();
    this.notifyIntensityListeners();
  }

  /**
   * Get the current intensity multiplier
   *
   * @returns Current intensity value
   */
  getIntensity(): number {
    return this.intensity;
  }

  /**
   * Set a specific duration value
   *
   * @param level - Duration level
   * @param ms - Duration in milliseconds
   */
  setDuration(level: DurationLevel, ms: number): void {
    this.durations[level] = Math.max(0, Math.round(ms));
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get a duration value (base, before intensity scaling)
   *
   * @param level - Duration level
   * @returns Duration in milliseconds
   */
  getDuration(level: DurationLevel): number {
    return this.durations[level];
  }

  /**
   * Get the effective duration (base × intensity)
   *
   * @param level - Duration level
   * @returns Effective duration in milliseconds
   */
  getEffectiveDuration(level: DurationLevel): number {
    const base = this.durations[level];
    if (base === 0) return 0;
    return Math.round(base * this.intensity);
  }

  /**
   * Set a specific easing value
   *
   * @param name - Easing name
   * @param value - CSS cubic-bezier string
   */
  setEasing(name: EasingName, value: string): void {
    this.easings[name] = value;
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get an easing value
   *
   * @param name - Easing name
   * @returns CSS cubic-bezier string
   */
  getEasing(name: EasingName): string {
    return this.easings[name];
  }

  /**
   * Set a specific distance value
   *
   * @param level - Magnitude level
   * @param px - Distance in pixels
   */
  setDistance(level: MagnitudeLevel, px: number): void {
    this.distances[level] = Math.max(0, px);
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get a distance value
   *
   * @param level - Magnitude level
   * @returns Distance in pixels
   */
  getDistance(level: MagnitudeLevel): number {
    return this.distances[level];
  }

  /**
   * Set a specific scale value
   *
   * @param level - Magnitude level
   * @param ratio - Scale ratio (0-1)
   */
  setScale(level: MagnitudeLevel, ratio: number): void {
    this.scales[level] = Math.max(0, Math.min(1, ratio));
    this.preset = 'custom';
    this.apply();
  }

  /**
   * Get a scale value
   *
   * @param level - Magnitude level
   * @returns Scale ratio
   */
  getScale(level: MagnitudeLevel): number {
    return this.scales[level];
  }

  /**
   * Subscribe to intensity changes
   *
   * @param callback - Function called when intensity changes
   * @returns Unsubscribe function
   */
  onIntensityChange(callback: (intensity: number) => void): () => void {
    this.intensityListeners.add(callback);
    return () => {
      this.intensityListeners.delete(callback);
    };
  }

  /**
   * Notify all intensity listeners
   */
  private notifyIntensityListeners(): void {
    this.intensityListeners.forEach(listener => listener(this.intensity));
  }

  /**
   * Enable or disable reduced motion respect
   *
   * @param enabled - Whether to respect prefers-reduced-motion
   */
  respectReducedMotion(enabled: boolean): void {
    if (this.respectReduced === enabled) return;

    this.respectReduced = enabled;

    if (enabled && typeof window !== 'undefined') {
      this.setupReducedMotionListener();
      // Apply current state
      if (this.reducedMotionQuery?.matches) {
        this.setIntensity(0);
      }
    } else if (!enabled && this.reducedMotionHandler) {
      // Remove listener
      this.reducedMotionQuery?.removeEventListener(
        'change',
        this.reducedMotionHandler
      );
      this.reducedMotionQuery = null;
      this.reducedMotionHandler = null;
    }
  }

  /**
   * Check if reduced motion is being respected
   */
  isRespectingReducedMotion(): boolean {
    return this.respectReduced;
  }

  /**
   * Check if user prefers reduced motion
   */
  prefersReducedMotion(): boolean {
    return this.reducedMotionQuery?.matches ?? false;
  }

  /**
   * Apply motion variables to a specific element
   *
   * @param element - Target element
   */
  applyToElement(element: HTMLElement): void {
    const vars = this.getVariables();

    for (const [name, value] of Object.entries(vars)) {
      element.style.setProperty(name, value);
    }
  }

  /**
   * Get all CSS variables as an object
   *
   * @returns All CSS variables
   */
  getVariables(): Record<string, string> {
    return motionCssVars(this.buildConfig());
  }

  /**
   * Reset to default preset
   */
  reset(): void {
    this.preset = DEFAULT_PRESET;
    const config = getPresetConfig(DEFAULT_PRESET);
    this.intensity = config.intensity;
    this.durations = { ...defaultDurations };
    this.easings = { ...defaultEasings };
    this.distances = { ...defaultDistances };
    this.scales = { ...defaultScales };

    // Re-check reduced motion
    if (this.respectReduced && this.reducedMotionQuery?.matches) {
      this.intensity = 0;
    }

    this.apply();
    this.notifyIntensityListeners();
  }

  /**
   * Export current configuration
   *
   * @returns Configuration object for serialization
   */
  export(): MotionConfig {
    return this.buildConfig();
  }

  /**
   * Import configuration
   *
   * @param config - Configuration to import (all fields optional, nested objects partial)
   */
  import(config: {
    preset?: MotionPreset | 'custom';
    intensity?: number;
    durations?: Partial<DurationTokens>;
    easings?: Partial<EasingTokens>;
    distances?: Partial<DistanceTokens>;
    scales?: Partial<ScaleTokens>;
  }): void {
    if (
      config.preset &&
      config.preset !== 'custom' &&
      isValidPreset(config.preset)
    ) {
      this.preset = config.preset;
      const presetConfig = getPresetConfig(config.preset);
      this.intensity = presetConfig.intensity;
    }
    if (config.intensity !== undefined) {
      this.intensity = Math.max(0, config.intensity);
    }
    if (config.durations) {
      this.durations = { ...this.durations, ...config.durations };
    }
    if (config.easings) {
      this.easings = { ...this.easings, ...config.easings };
    }
    if (config.distances) {
      this.distances = { ...this.distances, ...config.distances };
    }
    if (config.scales) {
      this.scales = { ...this.scales, ...config.scales };
    }

    this.apply();
    this.notifyIntensityListeners();
  }

  /**
   * Destroy the motion manager and clean up all resources
   */
  /** @codexApi {"parent":"pithy.design-system.motion.motion-manager","name":"destroy","stability":"stable","signature":"() => void"} */
  destroy(): void {
    // Remove reduced motion listener
    if (this.reducedMotionHandler && this.reducedMotionQuery) {
      this.reducedMotionQuery.removeEventListener(
        'change',
        this.reducedMotionHandler
      );
    }
    this.reducedMotionQuery = null;
    this.reducedMotionHandler = null;

    // Clear listeners
    this.intensityListeners.clear();

    // Remove CSS variables from target
    if (this.target) {
      const vars = this.getVariables();
      for (const name of Object.keys(vars)) {
        this.target.style.removeProperty(name);
      }
    }

    // Remove keyframes
    if (typeof document !== 'undefined') {
      removeKeyframes();
    }

    this.target = null;
  }
}

// ==================== Global Instance ====================

let globalManager: MotionManager | null = null;

/**
 * Initialize the global motion manager
 *
 * @param options - Initialization options
 * @returns The motion manager instance
 *
 * @example
 * initMotion({ preset: 'snappy' });
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-manager","name":"initMotion","stability":"stable","signature":"(options?: MotionOptions) => MotionManager"} */
export function initMotion(options?: MotionOptions): MotionManager {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }

  globalManager = new MotionManager(options);
  return globalManager;
}

/**
 * Get the global motion manager instance
 *
 * @returns The motion manager or null if not initialized
 *
 * @example
 * const manager = getMotionManager();
 * manager?.setPreset('calm');
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-manager","name":"getMotionManager","stability":"stable","signature":"() => MotionManager | null"} */
export function getMotionManager(): MotionManager | null {
  return globalManager;
}

/**
 * Destroy the global motion manager and clean up all resources
 *
 * @example
 * destroyMotion();
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-manager","name":"destroyMotion","stability":"stable","signature":"() => void"} */
export function destroyMotion(): void {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }
}
