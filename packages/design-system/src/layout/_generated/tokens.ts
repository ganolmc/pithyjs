// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// Container-query breakpoint tokens for responsive layout utilities.
// These define the widths at which container-query-based responsive
// classes (e.g. `u-grid-cols-sm-3`) take effect.

export const CONTAINER_BREAKPOINT_NAMES = ["sm", "md", "lg", "xl"] as const;

export type ContainerBreakpoint = (typeof CONTAINER_BREAKPOINT_NAMES)[number];

export const CONTAINER_BREAKPOINTS: Record<ContainerBreakpoint, string> = {
  sm: "30rem",
  md: "48rem",
  lg: "64rem",
  xl: "80rem",
} as const;
