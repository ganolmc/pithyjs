// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// ============================================
// Types - auto-generated from tokens.json
// ============================================

/** Control size variants */
export type ControlSize = "sm" | "md" | "lg";

/** Focus ring visibility mode */
export type FocusMode = "auto" | "always";

/** Available a11y presets */
export type A11yPreset = "default" | "strict" | "compact";

/** Interaction state types */
export type InteractionState = "hover" | "pressed" | "selected" | "dragged" | "disabled";

// ============================================
// CSS Variable Names - auto-generated from tokens.json
// ============================================

export const A11Y_CSS_VARS = {
  // control
  controlMinWidth: "--control-min-width",
  controlMinHeight: "--control-min-height",
  controlMinHeightSm: "--control-min-height-sm",
  controlMinHeightMd: "--control-min-height-md",
  controlMinHeightLg: "--control-min-height-lg",
  controlMinTouch: "--control-min-touch",
  controlLineHeight: "--control-line-height",
  controlPaddingXSm: "--control-padding-x-sm",
  controlPaddingXMd: "--control-padding-x-md",
  controlPaddingXLg: "--control-padding-x-lg",
  controlPaddingYSm: "--control-padding-y-sm",
  controlPaddingYMd: "--control-padding-y-md",
  controlPaddingYLg: "--control-padding-y-lg",
  controlGapSm: "--control-gap-sm",
  controlGapMd: "--control-gap-md",
  controlGapLg: "--control-gap-lg",
  // state
  stateHoverOpacity: "--state-hover-opacity",
  statePressedOpacity: "--state-pressed-opacity",
  stateSelectedOpacity: "--state-selected-opacity",
  stateDraggedOpacity: "--state-dragged-opacity",
  stateDisabledOpacity: "--state-disabled-opacity",
  stateDisabledSurfaceOpacity: "--state-disabled-surface-opacity",
  // focus
  focusRingWidth: "--focus-ring-width",
  focusRingOffset: "--focus-ring-offset",
  focusRingStyle: "--focus-ring-style",
  // timing
  timingToastDuration: "--a11y-timing-toast-duration",
  timingToastDurationLong: "--a11y-timing-toast-duration-long",
  timingTooltipDelay: "--a11y-timing-tooltip-delay",
  timingDebounce: "--a11y-timing-debounce",
  // hooks
  hooksHighContrastMode: "--a11y-high-contrast-mode",
  hooksFocusVisibleAlways: "--a11y-focus-visible-always",
  hooksReducedMotion: "--a11y-reduced-motion",
  hooksIncreasedContrast: "--a11y-increased-contrast",
  hooksForcedColors: "--a11y-forced-colors",
} as const;

// ============================================
// Token Values - auto-generated from tokens.json
// ============================================

export const CONTROL_TOKENS = {
  "min-width": "2.75rem",
  "min-height": "2.75rem",
  "min-height-sm": "2rem",
  "min-height-md": "2.5rem",
  "min-height-lg": "3rem",
  "min-touch": "2.75rem",
  "line-height": "1.4",
  "padding-x-sm": "0.75rem",
  "padding-x-md": "1rem",
  "padding-x-lg": "1.25rem",
  "padding-y-sm": "0.375rem",
  "padding-y-md": "0.5rem",
  "padding-y-lg": "0.625rem",
  "gap-sm": "0.5rem",
  "gap-md": "0.75rem",
  "gap-lg": "1rem",
} as const;

export const STATE_TOKENS = {
  "hover-opacity": "0.08",
  "pressed-opacity": "0.12",
  "selected-opacity": "0.16",
  "dragged-opacity": "0.16",
  "disabled-opacity": "0.38",
  "disabled-surface-opacity": "0.12",
} as const;

export const FOCUS_TOKENS = {
  "ring-width": "2px",
  "ring-offset": "2px",
  "ring-style": "solid",
} as const;

export const TIMING_TOKENS = {
  "toast-duration": "5000",
  "toast-duration-long": "8000",
  "tooltip-delay": "300",
  "debounce": "150",
} as const;

export const HOOKS_TOKENS = {
  "high-contrast-mode": "0",
  "focus-visible-always": "0",
  "reduced-motion": "0",
  "increased-contrast": "0",
  "forced-colors": "0",
} as const;

export const A11Y_PRESETS = {
  default: {
    description: "Standard accessibility settings",
    controlSize: "md" as ControlSize,
    focusMode: "auto" as FocusMode,
  },
  strict: {
    description: "Enhanced accessibility for WCAG AAA compliance",
    controlSize: "lg" as ControlSize,
    focusMode: "always" as FocusMode,
  },
  compact: {
    description: "Smaller controls for dense UIs (use with caution)",
    controlSize: "sm" as ControlSize,
    focusMode: "auto" as FocusMode,
  },
} as const;

export const DEFAULT_PRESET: A11yPreset = "default";
