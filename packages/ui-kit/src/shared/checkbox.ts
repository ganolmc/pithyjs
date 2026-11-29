/** @codex { "id": "pithy.ui-kit.shared-checkbox", "title": "Shared Checkbox Constants", "category": "types" } */

/**
 * Shared constants for the Checkbox / CheckboxGroup atoms.
 * Single source of truth for ID generation.
 *
 * **SSR:** Counters are module-level state. Call `resetCheckboxIdCounter()` and
 * `resetCheckboxGroupIdCounter()` between SSR requests to ensure deterministic
 * IDs (same pattern as `resetSectionIdCounter()` in section templates).
 */

let checkboxIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-checkbox","name":"generateCheckboxId","stability":"stable","signature":"() => string"} */
export function generateCheckboxId(): string {
  return `ui-checkbox-${++checkboxIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-checkbox","name":"resetCheckboxIdCounter","stability":"stable","signature":"() => void"} */
export function resetCheckboxIdCounter(): void {
  checkboxIdCounter = 0;
}

let checkboxGroupIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-checkbox","name":"generateCheckboxGroupId","stability":"stable","signature":"() => string"} */
export function generateCheckboxGroupId(): string {
  return `ui-checkbox-group-${++checkboxGroupIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-checkbox","name":"resetCheckboxGroupIdCounter","stability":"stable","signature":"() => void"} */
export function resetCheckboxGroupIdCounter(): void {
  checkboxGroupIdCounter = 0;
}
