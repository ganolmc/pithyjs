/** @codex { "id": "pithy.ui-kit.shared-types", "title": "Shared UI-Kit Types", "category": "types" } */

/**
 * Shared types and utilities for ui-kit components.
 */

import type { ControlSize } from '@pithyjs/design-system';
import { COLOR_TOKENS } from '@pithyjs/design-system/colors';

// -- Semantic colors (Button, Badge, Alert, Tag, etc.) ------------------------
// Derived from design system COLOR_TOKENS — single source of truth.

/** @codexApi {"parent":"pithy.ui-kit.shared-types","name":"SEMANTIC_COLORS","stability":"stable","signature":"readonly [\"primary\", \"secondary\", \"tertiary\", \"success\", \"info\", \"warning\", \"danger\"]"} */
export const SEMANTIC_COLORS = [
  ...COLOR_TOKENS.brand,
  ...COLOR_TOKENS.status,
] as const;
/** @codexApi {"parent":"pithy.ui-kit.shared-types","name":"SemanticColor","stability":"stable","signature":"type SemanticColor = \"primary\" | \"secondary\" | \"tertiary\" | \"success\" | \"info\" | \"warning\" | \"danger\""} */
export type SemanticColor = (typeof SEMANTIC_COLORS)[number];

// -- Control sizes (runtime tuple synced with ControlSize) --------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-types","name":"CONTROL_SIZES","stability":"stable","signature":"readonly [\"sm\", \"md\", \"lg\"] satisfies readonly ControlSize[]"} */
export const CONTROL_SIZES = [
  'sm',
  'md',
  'lg',
] as const satisfies readonly ControlSize[];

// -- Orientation (axis vocabulary shared by Stack, Card, Divider, etc.) -------

/** @codexApi {"parent":"pithy.ui-kit.shared-types","name":"ORIENTATIONS","stability":"stable","signature":"readonly [\"vertical\", \"horizontal\"]"} */
export const ORIENTATIONS = ['vertical', 'horizontal'] as const;
/** @codexApi {"parent":"pithy.ui-kit.shared-types","name":"Orientation","stability":"stable","signature":"type Orientation = \"vertical\" | \"horizontal\""} */
export type Orientation = (typeof ORIENTATIONS)[number];

// -- Shared form control props ------------------------------------------------
// Common props for focusable form atoms (Input, Select, Textarea).
// Each atom extends this with its own specific props.

/** @codexApi {"parent":"pithy.ui-kit.shared-types","name":"FormControlBaseProps","stability":"stable","signature":"interface FormControlBaseProps"} */
export interface FormControlBaseProps {
  /** Explicit element ID — overrides auto-generated ID. Used by FormField for label association. */
  id?: string;
  /** Accessible label — required for all form controls */
  label: string;
  /** Control size (default: "md") */
  size?: ControlSize;
  /** Disabled state — static boolean or signal accessor */
  disabled?: boolean | (() => boolean);
  /** Readonly state — static boolean or signal accessor */
  readonly?: boolean | (() => boolean);
  /** Required field — sets aria-required */
  required?: boolean;
  /** Error state — visual only, sets aria-invalid */
  error?: boolean | (() => boolean);
  /** Error message — shown below control when error is truthy */
  errorMessage?: string | (() => string);
  /** Helper text — persistent hint below control */
  helperText?: string;
  /** Success state — visual only */
  success?: boolean | (() => boolean);
  /** Loading state — shows spinner, sets aria-busy */
  loading?: boolean | (() => boolean);
}
