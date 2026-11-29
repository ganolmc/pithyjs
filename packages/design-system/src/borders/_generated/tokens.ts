// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// ============================================
// Types - auto-generated from tokens.json
// ============================================

/** Border width levels - auto-generated from tokens.json */
export type BorderWidthLevel = "none" | "hairline" | "thin" | "medium" | "thick";

/** Border style types - auto-generated from tokens.json */
export type BorderStyleType = "none" | "solid" | "dashed" | "dotted" | "double";

/** Semantic border tokens - auto-generated from tokens.json */
export type SemanticBorderToken = "divider" | "card" | "control" | "control-hover" | "control-focus" | "control-disabled" | "focus-ring" | "error" | "success" | "warning" | "info";

/** Border presets - auto-generated from tokens.json */
export type BorderPresetLevel = "minimal" | "subtle" | "standard" | "strong";

/** Ring width levels - auto-generated from tokens.json */
export type RingWidthLevel = "none" | "sm" | "default" | "md" | "lg";

/** Ring offset levels - auto-generated from tokens.json */
export type RingOffsetLevel = "none" | "sm" | "default" | "md";

/** Ring color levels - auto-generated from tokens.json */
export type RingColorLevel = "primary" | "subtle" | "error" | "success" | "warning" | "info" | "invert";

// ============================================
// Constant arrays derived from tokens.json
// ============================================

export const BORDER_WIDTH_LEVELS: readonly BorderWidthLevel[] = ["none", "hairline", "thin", "medium", "thick"] as const;
export const BORDER_STYLE_TYPES: readonly BorderStyleType[] = ["none", "solid", "dashed", "dotted", "double"] as const;
export const SEMANTIC_BORDER_TOKENS: readonly SemanticBorderToken[] = ["divider", "card", "control", "control-hover", "control-focus", "control-disabled", "focus-ring", "error", "success", "warning", "info"] as const;
export const BORDER_PRESET_LEVELS: readonly BorderPresetLevel[] = ["minimal", "subtle", "standard", "strong"] as const;
export const RING_WIDTH_LEVELS: readonly RingWidthLevel[] = ["none", "sm", "default", "md", "lg"] as const;
export const RING_OFFSET_LEVELS: readonly RingOffsetLevel[] = ["none", "sm", "default", "md"] as const;
export const RING_COLOR_LEVELS: readonly RingColorLevel[] = ["primary", "subtle", "error", "success", "warning", "info", "invert"] as const;

// ============================================
// Token values
// ============================================

export const BORDER_WIDTH_VALUES: Record<BorderWidthLevel, string> = {
  none: "0px",
  hairline: "1px",
  thin: "2px",
  medium: "3px",
  thick: "4px",
};

export const BORDER_STYLE_VALUES: Record<BorderStyleType, string> = {
  none: "none",
  solid: "solid",
  dashed: "dashed",
  dotted: "dotted",
  double: "double",
};

export const RING_WIDTH_VALUES: Record<RingWidthLevel, string> = {
  none: "0px",
  sm: "1px",
  default: "2px",
  md: "3px",
  lg: "4px",
};

export const RING_OFFSET_VALUES: Record<RingOffsetLevel, string> = {
  none: "0px",
  sm: "1px",
  default: "2px",
  md: "4px",
};

export const RING_COLOR_VALUES: Record<RingColorLevel, string> = {
  primary: "var(--color-primary)",
  subtle: "var(--color-primary-disabled)",
  error: "var(--color-danger)",
  success: "var(--color-success)",
  warning: "var(--color-warning)",
  info: "var(--color-info)",
  invert: "var(--color-surface)",
};
