/** @codex { "id": "pithy.ui-kit.shared-select", "title": "Shared Select Constants", "category": "types" } */

/**
 * Shared constants for form Select component.
 * Single source of truth for select option types and ID generation.
 */

// ---------------------------------------------------------------------------
// Select option shape
// ---------------------------------------------------------------------------

export interface SelectOption {
  /** Option value — used as the selected value. Must be non-empty; empty string is reserved as the "no selection" sentinel. */
  value: string;
  /** Display label — shown in the dropdown and trigger */
  label: string;
  /** Whether this option is disabled */
  disabled?: boolean;
}

// ---------------------------------------------------------------------------
// Auto-generated IDs — stable Select instance IDs for component wiring/a11y
// ---------------------------------------------------------------------------

let selectIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-select","name":"generateSelectId","stability":"stable","signature":"() => string"} */
export function generateSelectId(): string {
  return `ui-select-${++selectIdCounter}`;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-select","name":"resetSelectIdCounter","stability":"stable","signature":"() => void"} */
export function resetSelectIdCounter(): void {
  selectIdCounter = 0;
}
