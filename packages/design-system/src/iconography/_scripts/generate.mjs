#!/usr/bin/env node
/**
 * Generate iconography TypeScript and SCSS tokens from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

// ============================================
// SCSS Generator
// ============================================

function generateIconographyScss(config) {
  const lines = [HEADER, ""];

  lines.push('@use "sass:map";');
  lines.push("");

  // Size tokens
  lines.push("// Icon size tokens (from tokens.json)");
  lines.push("$size-tokens: (");
  for (const [level, value] of Object.entries(config.categories.size.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Weight tokens
  lines.push("// Icon weight tokens (from tokens.json)");
  lines.push("$weight-tokens: (");
  for (const [level, value] of Object.entries(config.categories.weight.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Button tokens
  lines.push("// Icon button tokens (from tokens.json)");
  lines.push("$button-tokens: (");
  for (const [level, value] of Object.entries(config.categories.button.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Stroke tokens
  lines.push("// Icon stroke tokens (from tokens.json)");
  lines.push("$stroke-tokens: (");
  for (const [level, value] of Object.entries(config.categories.stroke.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Presets
  lines.push("// Presets (from tokens.json)");
  lines.push("$presets: (");
  for (const [name, preset] of Object.entries(config.presets)) {
    lines.push(`  ${name}: ${preset.scaleFactor},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Token generation mixin
  lines.push("// Token generation mixin");
  lines.push("@mixin tokens($scale-factor: 1) {");
  lines.push("  :root {");
  lines.push("    --icon-scale-factor: #{$scale-factor};");
  lines.push("");
  lines.push("    @each $level, $size in $size-tokens {");
  lines.push("      --icon-size-#{$level}: #{$size * $scale-factor}px;");
  lines.push("    }");
  lines.push("");
  lines.push("    @each $level, $weight in $weight-tokens {");
  lines.push("      --icon-weight-#{$level}: #{$weight};");
  lines.push("    }");
  lines.push("");
  lines.push("    @each $level, $size in $button-tokens {");
  lines.push("      --icon-button-#{$level}: #{$size * $scale-factor}px;");
  lines.push("    }");
  lines.push("");
  lines.push("    @each $level, $width in $stroke-tokens {");
  lines.push("      --icon-stroke-#{$level}: #{$width}px;");
  lines.push("    }");
  lines.push("  }");
  lines.push("}");
  lines.push("");

  // Helper functions
  lines.push("// Helper functions");
  lines.push("@function icon-size($level) {");
  lines.push("  @if map.has-key($size-tokens, $level) {");
  lines.push("    @return map.get($size-tokens, $level) * 1px;");
  lines.push("  }");
  lines.push('  @error "Unknown icon size level: #{$level}";');
  lines.push("}");
  lines.push("");
  lines.push("@function icon-size-var($level) {");
  lines.push("  @return var(--icon-size-#{$level});");
  lines.push("}");
  lines.push("");
  lines.push("@function icon-button($level) {");
  lines.push("  @if map.has-key($button-tokens, $level) {");
  lines.push("    @return map.get($button-tokens, $level) * 1px;");
  lines.push("  }");
  lines.push('  @error "Unknown icon button level: #{$level}";');
  lines.push("}");
  lines.push("");
  lines.push("@function icon-button-var($level) {");
  lines.push("  @return var(--icon-button-#{$level});");
  lines.push("}");
  lines.push("");
  lines.push("@function icon-weight($level) {");
  lines.push("  @if map.has-key($weight-tokens, $level) {");
  lines.push("    @return map.get($weight-tokens, $level);");
  lines.push("  }");
  lines.push('  @error "Unknown icon weight level: #{$level}";');
  lines.push("}");
  lines.push("");
  lines.push("@function icon-weight-var($level) {");
  lines.push("  @return var(--icon-weight-#{$level});");
  lines.push("}");
  lines.push("");
  lines.push("@function icon-stroke($level) {");
  lines.push("  @if map.has-key($stroke-tokens, $level) {");
  lines.push("    @return map.get($stroke-tokens, $level) * 1px;");
  lines.push("  }");
  lines.push('  @error "Unknown icon stroke level: #{$level}";');
  lines.push("}");
  lines.push("");
  lines.push("@function icon-stroke-var($level) {");
  lines.push("  @return var(--icon-stroke-#{$level});");
  lines.push("}");
  lines.push("");

  // Auto-include with default scale
  lines.push("// Auto-include tokens with default scale");
  lines.push("@include tokens(1);");

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateIconographyTs(config) {
  const lines = [HEADER, ""];

  // Level arrays
  const sizeLevels = config.categories.size.levels;
  const buttonLevels = config.categories.button.levels;
  const strokeLevels = config.categories.stroke.levels;
  const presetNames = Object.keys(config.presets);

  lines.push("// Level arrays (source of truth for types)");
  lines.push(`export const SIZE_LEVELS = [${sizeLevels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const BUTTON_LEVELS = [${buttonLevels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const STROKE_LEVELS = [${strokeLevels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const PRESET_NAMES = [${presetNames.map(n => `"${n}"`).join(", ")}] as const;`);
  lines.push("");

  // Derived types
  lines.push("// Derived types");
  lines.push("export type IconSizeLevel = (typeof SIZE_LEVELS)[number];");
  lines.push("export type IconButtonLevel = (typeof BUTTON_LEVELS)[number];");
  lines.push("export type IconStrokeLevel = (typeof STROKE_LEVELS)[number];");
  lines.push("export type IconographyPreset = (typeof PRESET_NAMES)[number];");
  lines.push("");

  // Token interfaces
  lines.push("// Token interfaces");
  lines.push("export type IconSizes = Record<IconSizeLevel, number>;");
  lines.push("export type IconWeights = Record<IconSizeLevel, number>;");
  lines.push("export type IconButtonSizes = Record<IconButtonLevel, number>;");
  lines.push("export type IconStrokes = Record<IconStrokeLevel, number>;");
  lines.push("");
  lines.push("export interface IconographyPresetConfig {");
  lines.push("  scaleFactor: number;");
  lines.push("}");
  lines.push("");

  // Preset configurations
  lines.push("// Preset configurations");
  lines.push("export const iconographyPresets: Record<IconographyPreset, IconographyPresetConfig> = {");
  for (const [name, preset] of Object.entries(config.presets)) {
    lines.push(`  ${name}: { scaleFactor: ${preset.scaleFactor} },`);
  }
  lines.push("};");
  lines.push("");

  lines.push(`export const defaultPreset: IconographyPreset = "${config.defaultPreset}";`);
  lines.push("");

  // Default token values
  lines.push("// Default token values");
  lines.push("export const defaultSizes: IconSizes = {");
  for (const [level, value] of Object.entries(config.categories.size.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push("};");
  lines.push("");

  lines.push("export const defaultWeights: IconWeights = {");
  for (const [level, value] of Object.entries(config.categories.weight.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push("};");
  lines.push("");

  lines.push("export const defaultButtonSizes: IconButtonSizes = {");
  for (const [level, value] of Object.entries(config.categories.button.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push("};");
  lines.push("");

  lines.push("export const defaultStrokes: IconStrokes = {");
  for (const [level, value] of Object.entries(config.categories.stroke.tokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push("};");
  lines.push("");

  // CSS variable prefixes
  lines.push("// CSS variable prefixes");
  lines.push("export const CSS_PREFIX = {");
  lines.push(`  size: "${config.categories.size.cssPrefix}",`);
  lines.push(`  weight: "${config.categories.weight.cssPrefix}",`);
  lines.push(`  button: "${config.categories.button.cssPrefix}",`);
  lines.push(`  stroke: "${config.categories.stroke.cssPrefix}",`);
  lines.push('  scaleFactor: "--icon-scale-factor",');
  lines.push("} as const;");

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping iconography (no tokens.json)");
} else {
  const ts = generateIconographyTs(config);
  const scss = generateIconographyScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ iconography");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
