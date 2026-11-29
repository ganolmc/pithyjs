/** @codex { "id": "pithy.ui-kit.entrance-config", "title": "Section Entrance Animation Config", "category": "runtime" } */

/**
 * Global entrance animation configuration for section templates.
 *
 * Controls whether and how sections animate when they scroll into view.
 * Set once at app init (typically from pithy.config.ts) — sections read
 * the config at mount time.
 *
 * Presets:
 * - "none"       — no entrance animations (accessibility-first, performance-focused)
 * - "subtle"     — fade only, no translate, fast duration
 * - "standard"   — fade + slide up, moderate duration (default)
 * - "expressive" — fade + slide + stagger + scale, deliberate duration (premium)
 */

/** @codexApi {"parent":"pithy.ui-kit.entrance-config","name":"EntrancePreset","stability":"stable","signature":"type EntrancePreset"} */
export type EntrancePreset = 'none' | 'subtle' | 'standard' | 'expressive';

/** @codexApi {"parent":"pithy.ui-kit.entrance-config","name":"EntranceConfig","stability":"stable","signature":"interface EntranceConfig"} */
export interface EntranceConfig {
  /** Animation preset (default: "standard") */
  preset: EntrancePreset;
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

const VALID_PRESETS: readonly EntrancePreset[] = [
  'none',
  'subtle',
  'standard',
  'expressive',
];

/**
 * Set the global entrance animation config.
 *
 * Applies a `data-entrance` attribute on `<html>` so both CSS and
 * `getEntranceConfig()` can read it. Typically you don't call this
 * directly — set `entrance.preset` in `pithy.config.ts` and the
 * framework applies it during bootstrap.
 *
 * @example
 * ```ts
 * import { setEntranceConfig } from "@pithyjs/ui-kit";
 * setEntranceConfig({ preset: "expressive" });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.entrance-config","name":"setEntranceConfig","stability":"stable","signature":"(config: Partial<EntranceConfig>) => void"} */
export function setEntranceConfig(config: Partial<EntranceConfig>): void {
  const preset = config.preset ?? 'standard';

  if (import.meta.env?.DEV && !VALID_PRESETS.includes(preset)) {
    console.warn(
      `[setEntranceConfig] Invalid preset: "${preset}". Expected one of: ${VALID_PRESETS.join(', ')}. Falling back to "standard".`
    );
  }

  const validated = VALID_PRESETS.includes(preset) ? preset : 'standard';

  // data-entrance on <html> is the single source of truth — read by
  // getEntranceConfig() and by CSS selectors like [data-entrance="expressive"]
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-entrance', validated);
  }
}

/**
 * Get the current entrance animation config.
 *
 * Reads `data-entrance` from `<html>` — set either by `pithy.config.ts`
 * via bootstrap or manually via `setEntranceConfig()`.
 */
/** @codexApi {"parent":"pithy.ui-kit.entrance-config","name":"getEntranceConfig","stability":"stable","signature":"() => EntranceConfig"} */
export function getEntranceConfig(): EntranceConfig {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-entrance');
    if (attr && VALID_PRESETS.includes(attr as EntrancePreset)) {
      return { preset: attr as EntrancePreset };
    }
  }
  return { preset: 'standard' };
}
