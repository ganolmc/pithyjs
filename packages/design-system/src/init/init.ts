/** @codex
{
  "id": "pithy.design-system.init.core",
  "title": "Design System Init Core",
  "category": "feature",
  "risk": "high"
}
*/

/**
 * Design System Initialization
 *
 * Unified entry point for initializing all design system modules.
 *
 * @example
 * ```typescript
 * import { initDesignSystem } from '@pithyjs/design-system';
 *
 * const ds = initDesignSystem({
 *   colors: { mode: 'light' },
 *   typography: true,
 *   shadows: { preset: 'elevated' },
 *   radius: { preset: 'rounded' },
 *   borders: { preset: 'standard' },
 *   spacing: { density: 'comfortable' },
 *   motion: { preset: 'snappy' },
 *   a11y: { preset: 'standard' },
 *   iconography: { preset: 'comfortable' },
 * });
 *
 * // Later: access managers
 * ds.theme?.setMode('dark');
 * ds.shadows?.setPreset('soft');
 * ds.spacing?.setDensity('compact');
 * ds.motion?.setPreset('calm');
 * ds.a11y?.setPreset('enhanced');
 * ds.iconography?.setPreset('spacious');
 *
 * // Cleanup on unmount
 * ds.destroy();
 * ```
 */

import type {
  DesignSystemConfig,
  DesignSystemManager,
  ColorsConfig,
  TypographyConfig,
  ShadowsConfig,
  RadiusConfig,
  BordersConfig,
  SpacingConfig,
  MotionConfig,
  A11yConfig,
  IconographyConfig,
} from './types';

// Import initialization functions
import { initTheme } from '../colors';
import { initTypography } from '../typography';
import { initShadowsWithSync, initShadows, getShadowManager } from '../shadows';
import { DEFAULT_PRESET as DEFAULT_SHADOW_PRESET } from '../shadows/_generated/tokens';
import { initRadius, getRadiusManager } from '../radius';
import { DEFAULT_PRESET as DEFAULT_RADIUS_PRESET } from '../radius/_generated/tokens';
import { initBorders, getBorderManager } from '../borders';
import { DEFAULT_PRESET as DEFAULT_BORDER_PRESET } from '../borders/presets';
import { initSpacing, getSpacingManager } from '../spacing';
import { DEFAULT_DENSITY } from '../spacing/_generated/tokens';
import { initMotion, getMotionManager } from '../motion';
import { DEFAULT_PRESET as DEFAULT_MOTION_PRESET } from '../motion/_generated/tokens';
import { initA11y, getA11yManager } from '../a11y';
import { DEFAULT_PRESET as DEFAULT_A11Y_PRESET } from '../a11y/_generated/tokens';
import { initIconography, getIconographyManager } from '../iconography';
import { defaultPreset as DEFAULT_ICONOGRAPHY_PRESET } from '../iconography/_generated/tokens';
import { createUpdate } from './update';
import { resolveTheme } from './resolve-theme';
// Shared with the static-CSS serializer so "is this module enabled" and "what
// are its options" cannot mean two different things on the two sides.
import {
  isModuleEnabled as isEnabled,
  moduleOptions as getOptions,
} from '../shared/config-resolution';

// ============================================
// Default Configuration
// ============================================

const DEFAULT_CONFIG: Required<Omit<DesignSystemConfig, 'target'>> & {
  target: HTMLElement | undefined;
} = {
  colors: true,
  typography: true,
  shadows: true,
  radius: true,
  borders: true,
  spacing: true,
  motion: true,
  a11y: true,
  iconography: true,
  target: undefined, // Will use document.documentElement
};

// ============================================
// Main Initialization Function
// ============================================

/**
 * Initialize the PithyJS Design System
 *
 * This is the recommended way to initialize all design system modules.
 * It handles proper initialization order and syncs modules with the theme.
 *
 * @param config - Configuration object for each module
 * @returns Manager object with access to all subsystems
 *
 * @example Basic usage with defaults
 * ```typescript
 * const ds = initDesignSystem();
 * ```
 *
 * @example Custom configuration
 * ```typescript
 * const ds = initDesignSystem({
 *   colors: { mode: 'dark' },
 *   typography: true,
 *   shadows: { preset: 'elevated' },
 *   radius: { preset: 'rounded' },
 *   borders: { preset: 'standard' },
 *   spacing: { density: 'comfortable' },
 * });
 * ```
 *
 * @example Selective initialization
 * ```typescript
 * const ds = initDesignSystem({
 *   colors: true,
 *   typography: false,  // Skip typography
 *   shadows: false,     // Skip shadows
 *   radius: true,
 *   borders: true,
 *   spacing: true,
 * });
 * ```
 */
export function initDesignSystem(
  config: DesignSystemConfig = {}
): DesignSystemManager {
  // Merge with defaults
  const finalConfig = { ...DEFAULT_CONFIG, ...config };

  // Track initialized modules
  const modules = {
    colors: false,
    typography: false,
    shadows: false,
    radius: false,
    borders: false,
    spacing: false,
    motion: false,
    a11y: false,
    iconography: false,
  };

  // Track managers
  let themeManager: ReturnType<typeof initTheme> | null = null;
  let typographyManager: ReturnType<typeof initTypography> | null = null;
  let shadowManager: ReturnType<typeof getShadowManager> = null;
  let radiusManager: ReturnType<typeof getRadiusManager> = null;
  let borderManager: ReturnType<typeof getBorderManager> = null;
  let spacingManager: ReturnType<typeof getSpacingManager> = null;
  let motionManager: ReturnType<typeof getMotionManager> = null;
  let a11yManager: ReturnType<typeof getA11yManager> = null;
  let iconographyManager: ReturnType<typeof getIconographyManager> = null;

  // Track cleanup functions
  const cleanupFns: Array<() => void> = [];

  // ========================================
  // 1. Initialize Colors (must be first - others depend on it)
  // ========================================
  if (isEnabled(finalConfig.colors)) {
    const colorOpts = getOptions<Exclude<ColorsConfig, boolean>>(
      finalConfig.colors
    );
    // Resolve through the same resolver the build-time palette uses, so the
    // values written here are byte-identical to the CSS already painted.
    themeManager = initTheme(resolveTheme(finalConfig.colors), {
      mode: colorOpts.mode,
      target: colorOpts.target ?? finalConfig.target,
    });
    modules.colors = true;
  }

  // ========================================
  // 2. Initialize Typography
  // ========================================
  if (isEnabled(finalConfig.typography)) {
    const typoOpts = getOptions<Exclude<TypographyConfig, boolean>>(
      finalConfig.typography
    );
    const { target: typoTarget, ...typoConfig } = typoOpts;
    const resolvedTypoTarget = typoTarget ?? finalConfig.target;
    typographyManager = initTypography(
      Object.keys(typoConfig).length > 0 ? typoConfig : undefined,
      resolvedTypoTarget ? { target: resolvedTypoTarget } : undefined
    );
    modules.typography = true;
  }

  // ========================================
  // 3. Initialize Shadows (synced with theme)
  // ========================================
  if (isEnabled(finalConfig.shadows)) {
    const shadowOpts = getOptions<Exclude<ShadowsConfig, boolean>>(
      finalConfig.shadows
    );

    if (themeManager) {
      const result = initShadowsWithSync(themeManager, {
        preset: shadowOpts.preset ?? DEFAULT_SHADOW_PRESET,
        target: shadowOpts.target ?? finalConfig.target,
      });
      shadowManager = result.shadowManager;
      cleanupFns.push(result.unsubscribe);
    } else {
      // Initialize without sync if no theme manager
      shadowManager = initShadows({
        preset: shadowOpts.preset ?? DEFAULT_SHADOW_PRESET,
        target: shadowOpts.target ?? finalConfig.target,
      });
    }
    modules.shadows = true;
  }

  // ========================================
  // 4. Initialize Radius (mode-independent)
  // ========================================
  if (isEnabled(finalConfig.radius)) {
    const radiusOpts = getOptions<Exclude<RadiusConfig, boolean>>(
      finalConfig.radius
    );

    radiusManager = initRadius({
      preset: radiusOpts.preset ?? DEFAULT_RADIUS_PRESET,
      target: radiusOpts.target ?? finalConfig.target,
    });
    modules.radius = true;
  }

  // ========================================
  // 5. Initialize Borders (mode-independent)
  // ========================================
  if (isEnabled(finalConfig.borders)) {
    const borderOpts = getOptions<Exclude<BordersConfig, boolean>>(
      finalConfig.borders
    );

    borderManager = initBorders({
      preset: borderOpts.preset ?? DEFAULT_BORDER_PRESET,
      target: borderOpts.target ?? finalConfig.target,
    });
    modules.borders = true;
  }

  // ========================================
  // 6. Initialize Spacing (mode-independent)
  // ========================================
  if (isEnabled(finalConfig.spacing)) {
    const spacingOpts = getOptions<Exclude<SpacingConfig, boolean>>(
      finalConfig.spacing
    );

    spacingManager = initSpacing({
      density: spacingOpts.density ?? DEFAULT_DENSITY,
      target: spacingOpts.target ?? finalConfig.target,
    });
    modules.spacing = true;
  }

  // ========================================
  // 7. Initialize Motion (mode-independent)
  // ========================================
  if (isEnabled(finalConfig.motion)) {
    const motionOpts = getOptions<Exclude<MotionConfig, boolean>>(
      finalConfig.motion
    );

    motionManager = initMotion({
      preset: motionOpts.preset ?? DEFAULT_MOTION_PRESET,
      target: motionOpts.target ?? finalConfig.target,
    });
    modules.motion = true;
  }

  // ========================================
  // 8. Initialize A11y (mode-independent, no theme sync needed)
  // ========================================
  if (isEnabled(finalConfig.a11y)) {
    const a11yOpts = getOptions<Exclude<A11yConfig, boolean>>(finalConfig.a11y);

    a11yManager = initA11y({
      preset: a11yOpts.preset ?? DEFAULT_A11Y_PRESET,
      controlSize: a11yOpts.controlSize,
      focusMode: a11yOpts.focusMode,
      target: a11yOpts.target ?? finalConfig.target,
    });
    modules.a11y = true;
  }

  // ========================================
  // 9. Initialize Iconography (mode-independent)
  // ========================================
  if (isEnabled(finalConfig.iconography)) {
    const iconOpts = getOptions<Exclude<IconographyConfig, boolean>>(
      finalConfig.iconography
    );

    iconographyManager = initIconography({
      preset: iconOpts.preset ?? DEFAULT_ICONOGRAPHY_PRESET,
      scaleFactor: iconOpts.scaleFactor,
      target: iconOpts.target ?? finalConfig.target,
    });
    modules.iconography = true;
  }

  // ========================================
  // Create Manager Object
  // ========================================
  const manager: DesignSystemManager = {
    theme: themeManager,
    typography: typographyManager,
    shadows: shadowManager,
    radius: radiusManager,
    borders: borderManager,
    spacing: spacingManager,
    motion: motionManager,
    a11y: a11yManager,
    iconography: iconographyManager,

    modules,

    // Assigned below via createUpdate(manager) so the closure can dispatch to
    // this manager's existing per-module instances (idempotent, no re-init).
    update: () => {},

    destroy() {
      // Run all cleanup functions (unsubscribe from theme sync)
      cleanupFns.forEach(fn => fn());
      cleanupFns.length = 0;

      // Destroy individual managers to clean up CSS variables
      themeManager?.destroy();
      typographyManager?.destroy();
      shadowManager?.destroy();
      radiusManager?.destroy();
      borderManager?.destroy();
      spacingManager?.destroy();
      motionManager?.destroy();
      a11yManager?.destroy();
      iconographyManager?.destroy();
    },
  };

  // Bind the generic apply seam to this manager. createUpdate closes over
  // `manager`, reusing the per-module manager instances above — re-invoking
  // update() never re-runs initDesignSystem or adds listeners.
  manager.update = createUpdate(manager);

  return manager;
}
