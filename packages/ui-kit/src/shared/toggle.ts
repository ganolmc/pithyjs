/** @codex { "id": "pithy.ui-kit.shared-toggle", "title": "Shared Toggle Constants", "category": "types" } */

/**
 * Shared constants for the Toggle atom.
 * Single source of truth for ID generation.
 *
 * **SSR:** Counter is module-level state. Call `resetToggleIdCounter()`
 * between SSR requests to ensure deterministic IDs (same pattern as
 * `resetCheckboxIdCounter()` / `resetRadioIdCounter()`).
 */

let toggleIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-toggle","name":"generateToggleId","stability":"stable","signature":"() => string"} */
export function generateToggleId(): string {
  return `ui-toggle-${++toggleIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-toggle","name":"resetToggleIdCounter","stability":"stable","signature":"() => void"} */
export function resetToggleIdCounter(): void {
  toggleIdCounter = 0;
}
