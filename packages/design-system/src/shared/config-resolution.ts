/** @codex
{
  "id": "pithy.design-system.shared.config-resolution",
  "title": "Design System Config Resolution Helpers",
  "category": "types",
  "description": "Shared, DOM-free helpers for interpreting a designSystem config's per-module boolean|object union.",
  "since": "0.1.0",
  "stability": "stable"
}
*/

/**
 * Helpers for interpreting the `boolean | object | undefined` union every
 * `designSystem` module config uses.
 *
 * Both consumers must agree exactly: `initDesignSystem()` decides which runtime
 * managers to start, and `resolveDesignSystemVars()` decides which token
 * families to serialize into static CSS. If they disagree, a category is either
 * emitted statically but never written on hydration, or the reverse — which is
 * the class of bug the static-export work exists to remove.
 *
 * This module is deliberately dependency-free so it can be imported from both
 * sides. `init/init.ts` pulls in every runtime manager (and therefore the DOM),
 * so it cannot be the shared home; the static-css serializer must stay loadable
 * from bare Node.
 */

/**
 * Whether a module config means "enabled".
 *
 * `undefined` means enabled — a config that omits a module gets the design
 * system's defaults rather than nothing.
 */
/** @codexApi {"parent":"pithy.design-system.shared.config-resolution","name":"isModuleEnabled","stability":"stable","signature":"(config: boolean | object | undefined) => boolean"} */
export function isModuleEnabled(config: boolean | object | undefined): boolean {
  if (config === undefined) return true;
  if (typeof config === 'boolean') return config;
  return true;
}

/**
 * Extract the options object from a module config.
 *
 * Returns `{}` for the boolean and `undefined` forms, so callers can read
 * option properties unconditionally and fall back to their own defaults.
 */
/** @codexApi {"parent":"pithy.design-system.shared.config-resolution","name":"moduleOptions","stability":"stable","signature":"<T extends object>(config: boolean | T | undefined) => Partial<T>"} */
export function moduleOptions<T extends object>(
  config: boolean | T | undefined
): Partial<T> {
  if (typeof config === 'object' && config !== null) {
    return config;
  }
  return {};
}
