#!/usr/bin/env node
/**
 * Generate color TypeScript and SCSS tokens from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

// ============================================
// TypeScript Generator
// ============================================

function generateColorsTs(config) {
  const lines = [HEADER, ""];

  // COLOR_TOKENS object
  const categoryNames = Object.keys(config.colorTokens.categories);

  lines.push("/**");
  lines.push(" * All color tokens organized by category");
  lines.push(" * Auto-generated from tokens.json");
  lines.push(" */");
  lines.push("export const COLOR_TOKENS = {");
  for (const [catName, catData] of Object.entries(config.colorTokens.categories)) {
    const tokens = catData.tokens.map(t => `"${t}"`).join(", ");
    lines.push(`  ${catName}: [${tokens}],`);
  }
  lines.push("} as const;");
  lines.push("");

  // ALL_TOKENS flattened array (derived from COLOR_TOKENS categories)
  lines.push("/**");
  lines.push(" * All valid color tokens (flattened from COLOR_TOKENS)");
  lines.push(" * Auto-generated from tokens.json");
  lines.push(" */");
  lines.push(`export const ALL_TOKENS = [`);
  for (const name of categoryNames) {
    lines.push(`  ...COLOR_TOKENS.${name},`);
  }
  lines.push(`] as const;`);
  lines.push("");

  // ColorToken type
  lines.push("/**");
  lines.push(" * Semantic color token names (derived from ALL_TOKENS)");
  lines.push(" */");
  lines.push("export type ColorToken = (typeof ALL_TOKENS)[number];");
  lines.push("");

  // TEXT_COLOR_TOKENS — the TS twin of `$text-color-tokens` below.
  //
  // Both emitters read the SAME `textSafe` flag. They did not: the SCSS side
  // honoured it while `_generated/tokens.ts` carried no equivalent, so
  // `designSystemPlugin`'s `enumerate.ts` kept building `u-text-*` from
  // ALL_TOKENS and shipped the six `u-text-categorical-*` classes the flag
  // exists to suppress — on the path every app actually uses.
  lines.push("/**");
  lines.push(" * Color tokens the `.u-text-*` utilities are generated for.");
  lines.push(" *");
  lines.push(' * Categories with `"textSafe": false` in tokens.json are omitted.');
  lines.push(" * NOT a claim that every member meets 4.5:1 as text — most are");
  lines.push(" * backgrounds. It is the list minus the categories solved to a");
  lines.push(" * non-text floor, which must not be offered as text at all.");
  lines.push(" *");
  lines.push(" * The TypeScript twin of `$text-color-tokens` in _tokens.scss.");
  lines.push(" * Two emitters, one flag: keep them derived from it, never from");
  lines.push(" * each other.");
  lines.push(" */");
  lines.push("export const TEXT_COLOR_TOKENS = [");
  for (const catData of Object.values(config.colorTokens.categories)) {
    if (catData.textSafe === false) continue;
    lines.push(`  // ${catData.description}`);
    for (const token of catData.tokens) {
      lines.push(`  '${token}',`);
    }
  }
  lines.push("] as const;");
  lines.push("");

  // COLOR_STATES
  const states = config.colorStates.tokens;
  lines.push("/**");
  lines.push(" * Interactive state variants");
  lines.push(" * Auto-generated from tokens.json");
  lines.push(" */");
  lines.push(`export const COLOR_STATES = [${states.map(s => `"${s}"`).join(", ")}] as const;`);
  lines.push("export type ColorState = (typeof COLOR_STATES)[number];");
  lines.push("");

  // STATE_VARIANT_TOKENS
  const stateVariants = config.stateVariantTokens.tokens;
  lines.push("/**");
  lines.push(" * Tokens that have state variants");
  lines.push(" * Auto-generated from tokens.json");
  lines.push(" */");
  lines.push(`export const STATE_VARIANT_TOKENS = [${stateVariants.map(t => `"${t}"`).join(", ")}] as const;`);
  lines.push("export type StateVariantToken = (typeof STATE_VARIANT_TOKENS)[number];");
  lines.push("");

  // REQUIRED_TOKENS
  const required = config.requiredTokens.tokens;
  lines.push("/**");
  lines.push(" * Required color tokens for a valid theme");
  lines.push(" * Auto-generated from tokens.json");
  lines.push(" */");
  lines.push(`export const REQUIRED_TOKENS = [${required.map(t => `"${t}"`).join(", ")}] as const;`);
  lines.push("export type RequiredColorToken = (typeof REQUIRED_TOKENS)[number];");
  lines.push("");

  return lines.join("\n");
}

// ============================================
// SCSS Generator
// ============================================

function generateColorsScss(config) {
  const lines = [HEADER, ""];

  // $color-tokens list
  lines.push("/// All color tokens that should have utilities");
  lines.push("/// Auto-generated from tokens.json");
  lines.push("$color-tokens: (");

  for (const catData of Object.values(config.colorTokens.categories)) {
    lines.push(`  // ${catData.description}`);
    for (const token of catData.tokens) {
      lines.push(`  "${token}",`);
    }
  }
  lines.push(") !default;");
  lines.push("");

  // $text-color-tokens list — the subset it is safe to set TEXT to.
  //
  // A category may opt out with `"textSafe": false` in tokens.json. Today only
  // `categorical` does: chart marks are solved to the 3:1 WCAG 1.4.11 asks of a
  // graphical object, not the 4.5:1 WCAG 1.4.3 asks of body text, so generating
  // `.u-text-categorical-N` would ship six utilities whose whole purpose is to
  // set text to a colour nothing measured it for.
  //
  // Derived from tokens.json rather than filtered by hand in the SCSS, because a
  // hand-maintained second list is the thing that drifts.
  lines.push("/// Color tokens the .u-text-* utilities are generated for");
  lines.push('/// Categories with "textSafe": false in tokens.json are omitted');
  lines.push("/// NOT a claim that every member meets 4.5:1 as text — most are");
  lines.push("/// backgrounds. It is the list minus the categories that are");
  lines.push("/// solved to a non-text floor and so must not be offered as text.");
  lines.push("$text-color-tokens: (");

  for (const catData of Object.values(config.colorTokens.categories)) {
    if (catData.textSafe === false) continue;
    lines.push(`  // ${catData.description}`);
    for (const token of catData.tokens) {
      lines.push(`  "${token}",`);
    }
  }
  lines.push(") !default;");
  lines.push("");

  // $state-types
  const states = config.colorStates.tokens;
  lines.push("/// Interactive state types");
  lines.push("/// Auto-generated from tokens.json");
  lines.push(`$state-types: (${states.map(s => `"${s}"`).join(", ")}) !default;`);
  lines.push("");

  // $state-variant-tokens
  const stateVariants = config.stateVariantTokens.tokens;
  lines.push("/// Tokens that have state variants");
  lines.push("/// Auto-generated from tokens.json");
  lines.push(`$state-variant-tokens: (${stateVariants.map(t => `"${t}"`).join(", ")}) !default;`);
  lines.push("");

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping colors (no tokens.json)");
} else {
  const ts = generateColorsTs(config);
  const scss = generateColorsScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ colors");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
