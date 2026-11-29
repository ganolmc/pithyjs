/** @codex { "id": "pithy.ui-kit.shared-radio", "title": "Shared Radio Constants", "category": "types" } */

/**
 * Shared constants for the Radio / RadioGroup atoms.
 * Single source of truth for ID generation.
 *
 * These counters are module-level state. In SSR environments, generated IDs can
 * become non-deterministic across requests unless the counters are reset between
 * requests. Call `resetRadioIdCounter()` and `resetRadioGroupIdCounter()`
 * between SSR requests when deterministic IDs are required.
 */

let radioIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-radio","name":"generateRadioId","stability":"stable","signature":"() => string"} */
export function generateRadioId(): string {
  return `ui-radio-${++radioIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-radio","name":"resetRadioIdCounter","stability":"stable","signature":"() => void"} */
export function resetRadioIdCounter(): void {
  radioIdCounter = 0;
}

let radioGroupIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-radio","name":"generateRadioGroupId","stability":"stable","signature":"() => string"} */
export function generateRadioGroupId(): string {
  return `ui-radio-group-${++radioGroupIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-radio","name":"resetRadioGroupIdCounter","stability":"stable","signature":"() => void"} */
export function resetRadioGroupIdCounter(): void {
  radioGroupIdCounter = 0;
}
