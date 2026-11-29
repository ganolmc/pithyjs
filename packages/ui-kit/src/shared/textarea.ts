/** @codex { "id": "pithy.ui-kit.shared-textarea", "title": "Shared Textarea Constants", "category": "types" } */

/**
 * Shared constants for form Textarea component.
 * Single source of truth for ID generation.
 */

// ---------------------------------------------------------------------------
// Auto-generated IDs — enables FormField <label for=""> association
// ---------------------------------------------------------------------------

let textareaIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-textarea","name":"generateTextareaId","stability":"stable","signature":"() => string"} */
export function generateTextareaId(): string {
  return `ui-textarea-${++textareaIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-textarea","name":"resetTextareaIdCounter","stability":"stable","signature":"() => void"} */
export function resetTextareaIdCounter(): void {
  textareaIdCounter = 0;
}
