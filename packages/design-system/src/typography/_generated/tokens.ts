// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// ============================================
// Types - auto-generated from tokens.json
// ============================================

/** Typography-specific spacing scale - auto-generated from tokens.json */
export type Spacing = "xs" | "sm" | "md" | "lg" | "xl";

/** Font family tokens - auto-generated from tokens.json */
export type FontFamily = "body" | "heading" | "mono";

/** Font size scale for utilities - auto-generated from tokens.json */
export type FontSize = "xs" | "sm" | "base" | "lg" | "xl" | "2xl" | "3xl" | "4xl";

/** Inline code/kbd sizing and spacing — em-based so every value scales relative to its parent text (headings, body, prose). Border-radius uses the dedicated --radius-* system. - auto-generated from tokens.json */
export type InlineCode = "font-size" | "padding-block" | "padding-inline" | "margin-inline";

/** Font weight scale - auto-generated from tokens.json */
export type FontWeight = "thin" | "extralight" | "light" | "normal" | "medium" | "semibold" | "bold" | "extrabold" | "black";

/** Line height scale - auto-generated from tokens.json */
export type LineHeight = "none" | "tight" | "snug" | "normal" | "relaxed" | "loose";

/** Letter spacing scale - auto-generated from tokens.json */
export type LetterSpacing = "tighter" | "tight" | "normal" | "wide" | "wider" | "widest";

/** Text alignment options - auto-generated from tokens.json */
export type TextAlign = "left" | "center" | "right" | "justify";

/** Text transform options - auto-generated from tokens.json */
export type TextTransform = "uppercase" | "lowercase" | "capitalize" | "normal-case";

/** Text decoration options - auto-generated from tokens.json */
export type TextDecoration = "underline" | "line-through" | "no-underline";

/** Text wrapping behavior - auto-generated from tokens.json */
export type TextWrap = "wrap" | "nowrap" | "balance" | "pretty";

/** Whitespace handling - auto-generated from tokens.json */
export type Whitespace = "normal" | "nowrap" | "pre" | "pre-line" | "pre-wrap";

/** Vertical alignment options - auto-generated from tokens.json */
export type VerticalAlign = "baseline" | "top" | "middle" | "bottom" | "text-top" | "text-bottom";

/** Display/hero text sizes - auto-generated from tokens.json */
export type DisplaySize = "1" | "2" | "3" | "4";

/** Prose container sizes - auto-generated from tokens.json */
export type ProseSize = "sm" | "lg" | "xl";

/** Line clamp values - auto-generated from tokens.json */
export type LineClamp = "1" | "2" | "3" | "4";

// ============================================
// Constant arrays derived from tokens.json
// ============================================

export const SPACINGS: readonly Spacing[] = ["xs", "sm", "md", "lg", "xl"] as const;
export const FONT_FAMILIES: readonly FontFamily[] = ["body", "heading", "mono"] as const;
export const FONT_SIZES: readonly FontSize[] = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl"] as const;
export const INLINE_CODES: readonly InlineCode[] = ["font-size", "padding-block", "padding-inline", "margin-inline"] as const;
export const FONT_WEIGHTS: readonly FontWeight[] = ["thin", "extralight", "light", "normal", "medium", "semibold", "bold", "extrabold", "black"] as const;
export const LINE_HEIGHTS: readonly LineHeight[] = ["none", "tight", "snug", "normal", "relaxed", "loose"] as const;
export const LETTER_SPACINGS: readonly LetterSpacing[] = ["tighter", "tight", "normal", "wide", "wider", "widest"] as const;
export const TEXT_ALIGNS: readonly TextAlign[] = ["left", "center", "right", "justify"] as const;
export const TEXT_TRANSFORMS: readonly TextTransform[] = ["uppercase", "lowercase", "capitalize", "normal-case"] as const;
export const TEXT_DECORATIONS: readonly TextDecoration[] = ["underline", "line-through", "no-underline"] as const;
export const TEXT_WRAPS: readonly TextWrap[] = ["wrap", "nowrap", "balance", "pretty"] as const;
export const WHITESPACES: readonly Whitespace[] = ["normal", "nowrap", "pre", "pre-line", "pre-wrap"] as const;
export const VERTICAL_ALIGNS: readonly VerticalAlign[] = ["baseline", "top", "middle", "bottom", "text-top", "text-bottom"] as const;
export const DISPLAY_SIZES: readonly DisplaySize[] = ["1", "2", "3", "4"] as const;
export const PROSE_SIZES: readonly ProseSize[] = ["sm", "lg", "xl"] as const;
export const LINE_CLAMPS: readonly LineClamp[] = ["1", "2", "3", "4"] as const;

// ============================================
// Token values (where applicable)
// ============================================

export const SPACING_VALUES: Record<Spacing, string> = {
  "xs": "0.5rem", // 8px
  "sm": "0.75rem", // 12px
  "md": "1.5rem", // 24px
  "lg": "2rem", // 32px
  "xl": "3rem", // 48px
};

export interface FontSizeValue {
  readonly value: string;
  readonly lineHeight: number;
}

export const FONT_SIZE_VALUES: Record<FontSize, FontSizeValue> = {
  "xs": { value: "0.75rem", lineHeight: 1.5 }, // 12px
  "sm": { value: "0.875rem", lineHeight: 1.5 }, // 14px
  "base": { value: "1rem", lineHeight: 1.5 }, // 16px
  "lg": { value: "1.125rem", lineHeight: 1.5 }, // 18px
  "xl": { value: "1.25rem", lineHeight: 1.4 }, // 20px
  "2xl": { value: "1.5rem", lineHeight: 1.35 }, // 24px
  "3xl": { value: "1.875rem", lineHeight: 1.3 }, // 30px
  "4xl": { value: "2.25rem", lineHeight: 1.25 }, // 36px
};

export const INLINE_CODE_VALUES: Record<InlineCode, string> = {
  "font-size": "0.875em", // 87.5% of parent text
  "padding-block": "0.125em",
  "padding-inline": "0.375em",
  "margin-inline": "0.15em", // breathing room around inline code within prose
};

export const FONT_WEIGHT_VALUES: Record<FontWeight, number> = {
  "thin": 100,
  "extralight": 200,
  "light": 300,
  "normal": 400,
  "medium": 500,
  "semibold": 600,
  "bold": 700,
  "extrabold": 800,
  "black": 900,
};

export const LINE_HEIGHT_VALUES: Record<LineHeight, number> = {
  "none": 1,
  "tight": 1.25,
  "snug": 1.375,
  "normal": 1.5,
  "relaxed": 1.625,
  "loose": 2,
};

export const LETTER_SPACING_VALUES: Record<LetterSpacing, string> = {
  "tighter": "-0.05em",
  "tight": "-0.025em",
  "normal": "0",
  "wide": "0.025em",
  "wider": "0.05em",
  "widest": "0.1em",
};

export const TEXT_ALIGN_VALUES: Record<TextAlign, string> = {
  "left": "left",
  "center": "center",
  "right": "right",
  "justify": "justify",
};

export const TEXT_TRANSFORM_VALUES: Record<TextTransform, string> = {
  "uppercase": "uppercase",
  "lowercase": "lowercase",
  "capitalize": "capitalize",
  "normal-case": "none",
};

export const TEXT_DECORATION_VALUES: Record<TextDecoration, string> = {
  "underline": "underline",
  "line-through": "line-through",
  "no-underline": "none",
};

export const TEXT_WRAP_VALUES: Record<TextWrap, string> = {
  "wrap": "wrap",
  "nowrap": "nowrap",
  "balance": "balance",
  "pretty": "pretty",
};

export const WHITESPACE_VALUES: Record<Whitespace, string> = {
  "normal": "normal",
  "nowrap": "nowrap",
  "pre": "pre",
  "pre-line": "pre-line",
  "pre-wrap": "pre-wrap",
};

export const VERTICAL_ALIGN_VALUES: Record<VerticalAlign, string> = {
  "baseline": "baseline",
  "top": "top",
  "middle": "middle",
  "bottom": "bottom",
  "text-top": "text-top",
  "text-bottom": "text-bottom",
};

export interface DisplaySizeValue {
  readonly fontSize: string;
  readonly lineHeight: number;
  readonly fontWeight: number;
  readonly letterSpacing: string;
}

export const DISPLAY_SIZE_VALUES: Record<DisplaySize, DisplaySizeValue> = {
  "1": { fontSize: "clamp(2.5rem, 5vw, 4rem)", lineHeight: 1.1, fontWeight: 700, letterSpacing: "-0.025em" },
  "2": { fontSize: "clamp(2rem, 4vw, 3.5rem)", lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" },
  "3": { fontSize: "clamp(1.75rem, 3vw, 3rem)", lineHeight: 1.2, fontWeight: 600, letterSpacing: "-0.015em" },
  "4": { fontSize: "clamp(1.5rem, 2.5vw, 2.5rem)", lineHeight: 1.25, fontWeight: 600, letterSpacing: "-0.01em" },
};

export interface ProseSizeValue {
  readonly fontSize: string;
  readonly maxWidth: string;
}

export const PROSE_SIZE_VALUES: Record<ProseSize, ProseSizeValue> = {
  "sm": { fontSize: "0.875rem", maxWidth: "60ch" },
  "lg": { fontSize: "1.125rem", maxWidth: "70ch" },
  "xl": { fontSize: "1.25rem", maxWidth: "75ch" },
};

export const LINE_CLAMP_VALUES: Record<LineClamp, number> = {
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
};

// ============================================
// Backward-compatible aliases
// ============================================

/** @deprecated Use SPACING_VALUES instead */
export const SPACING_TOKENS = SPACING_VALUES;

/** @deprecated Use FONT_WEIGHT_VALUES instead */
export const FONT_WEIGHT_TOKENS = FONT_WEIGHT_VALUES;
