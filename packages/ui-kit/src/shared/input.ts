/** @codex { "id": "pithy.ui-kit.shared-input", "title": "Shared Input Constants", "category": "types" } */

/**
 * Shared constants for form Input component (and future form atoms).
 * Single source of truth for input types and ID generation.
 */

// ---------------------------------------------------------------------------
// Input types — standard text-like HTML input types
// ---------------------------------------------------------------------------

export const INPUT_TYPES = [
  'text',
  'email',
  'password',
  'number',
  'tel',
  'url',
] as const;

export type InputType = (typeof INPUT_TYPES)[number];

// ---------------------------------------------------------------------------
// Auto-generated IDs — enables FormField <label for=""> association
// ---------------------------------------------------------------------------

let inputIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-input","name":"generateInputId","stability":"stable","signature":"() => string"} */
export function generateInputId(): string {
  return `ui-input-${++inputIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-input","name":"resetInputIdCounter","stability":"stable","signature":"() => void"} */
export function resetInputIdCounter(): void {
  inputIdCounter = 0;
}
