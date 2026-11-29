/** @codex
{
  "id": "pithy.design-system.shadows.integration",
  "title": "Colors-Shadows Integration",
  "category": "runtime"
}
*/

/**
 * Integration utilities for coordinating shadows with the colors module
 *
 * This file provides helper functions to sync shadows with ThemeManager
 * from the colors module. Both modules are independent but can be connected
 * for seamless light/dark mode transitions.
 */

import { ShadowManager, getShadowManager, initShadows } from './shadow-manager';
import type { ShadowOptions, ThemeMode } from './types';

/**
 * Internal: Sync shadows with ThemeManager mode changes
 * Used by initShadowsWithSync
 */
function syncWithThemeManager(
  themeManager: ThemeManagerLike,
  shadowManager?: ShadowManager
): () => void {
  const manager = shadowManager ?? getShadowManager();

  if (!manager) {
    console.warn(
      '[shadows] Cannot sync: ShadowManager not initialized. Call initShadows() first.'
    );
    return () => {};
  }

  // Sync initial mode
  const initialMode = themeManager.getMode() as ThemeMode;
  manager.setMode(initialMode);

  // Subscribe to theme mode changes
  const unsubscribe = themeManager.onModeChange((mode: string) => {
    manager.setMode(mode as ThemeMode);
  });

  return unsubscribe;
}

/**
 * Initialize shadows with automatic ThemeManager sync
 * Convenience function that combines initShadows + syncWithThemeManager
 *
 * @param themeManager - The ThemeManager instance from colors module
 * @param options - Shadow options
 * @returns Object with shadowManager and unsubscribe function
 *
 * @example
 * import { initTheme, getThemeManager } from '@pithyjs/design-system/colors';
 * import { initShadowsWithSync } from '@pithyjs/design-system/shadows';
 *
 * const theme = initTheme(myTheme);
 * const { shadowManager, unsubscribe } = initShadowsWithSync(theme, { preset: 'soft' });
 */
/** @codexApi {"parent":"pithy.design-system.shadows.integration","name":"initShadowsWithSync","stability":"stable","signature":"(themeManager: ThemeManagerLike, options?: ShadowOptions) => { shadowManager: ShadowManager; unsubscribe: () => void }"} */
export function initShadowsWithSync(
  themeManager: ThemeManagerLike,
  options?: ShadowOptions
): { shadowManager: ShadowManager; unsubscribe: () => void } {
  // Get initial mode from theme
  const initialMode = themeManager.getMode() as ThemeMode;

  // Initialize shadows with theme's current mode
  const shadowManager = initShadows({
    ...options,
    mode: initialMode,
  });

  // Set up sync
  const unsubscribe = syncWithThemeManager(themeManager, shadowManager);

  return { shadowManager, unsubscribe };
}

/**
 * Minimal interface for ThemeManager compatibility
 * This allows the shadows module to work with ThemeManager
 * without importing the entire colors module
 */
export interface ThemeManagerLike {
  getMode(): string;
  onModeChange(callback: (mode: string) => void): () => void;
}
