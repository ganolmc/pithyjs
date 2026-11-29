#!/usr/bin/env node
/**
 * Generate borders TypeScript and SCSS tokens from tokens.json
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

function generateBordersScss(config) {
  const lines = [HEADER, ""];

  // Border color references
  if (config.borderColors) {
    lines.push("// Border color variable references");
    lines.push("$border-colors: (");
    for (const [name, { value }] of Object.entries(config.borderColors.tokens)) {
      lines.push(`  ${name}: ${value},`);
    }
    lines.push(") !default;");
    lines.push("");
  }

  // Output each category as SCSS map
  for (const [categoryName, category] of Object.entries(config.categories)) {
    const mapName = categoryName.replace(/-/g, "-") + "s";
    lines.push(`// ${categoryName} values`);
    lines.push(`$${mapName}: (`);
    for (const [name, { value, comment }] of Object.entries(category.tokens)) {
      const commentStr = comment ? ` // ${comment}` : "";
      lines.push(`  ${name}: ${value},${commentStr}`);
    }
    lines.push(") !default;");
    lines.push("");
  }

  if (config.rings) {
    lines.push("// Ring width values");
    lines.push("$ring-widths: (");
    for (const [name, { value }] of Object.entries(config.rings.widths.tokens)) {
      lines.push(`  ${name}: ${value},`);
    }
    lines.push(") !default;");
    lines.push("");

    lines.push("// Ring offset values");
    lines.push("$ring-offsets: (");
    for (const [name, { value }] of Object.entries(config.rings.offsets.tokens)) {
      lines.push(`  ${name}: ${value},`);
    }
    lines.push(") !default;");
    lines.push("");

    if (config.rings.colors) {
      lines.push("// Ring color values");
      lines.push("$ring-colors: (");
      for (const [name, { value }] of Object.entries(config.rings.colors.tokens)) {
        lines.push(`  ${name}: ${value},`);
      }
      lines.push(") !default;");
      lines.push("");
    }
  }

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateBordersTs(config) {
  const lines = [HEADER, ""];

  // Generate types from tokens.json (single source of truth)
  const widthLevels = Object.keys(config.categories["border-width"].tokens);
  const styleTypes = Object.keys(config.categories["border-style"].tokens);

  lines.push("// ============================================");
  lines.push("// Types - auto-generated from tokens.json");
  lines.push("// ============================================");
  lines.push("");
  lines.push("/** Border width levels - auto-generated from tokens.json */");
  lines.push(`export type BorderWidthLevel = ${widthLevels.map(l => `"${l}"`).join(" | ")};`);
  lines.push("");
  lines.push("/** Border style types - auto-generated from tokens.json */");
  lines.push(`export type BorderStyleType = ${styleTypes.map(t => `"${t}"`).join(" | ")};`);
  lines.push("");

  // Generate semantic border types
  if (config.semanticBorders) {
    const semanticBorders = Object.keys(config.semanticBorders.tokens);
    lines.push("/** Semantic border tokens - auto-generated from tokens.json */");
    lines.push(`export type SemanticBorderToken = ${semanticBorders.map(s => `"${s}"`).join(" | ")};`);
    lines.push("");
  }

  // Generate preset types
  if (config.presets) {
    const presets = Object.keys(config.presets.tokens);
    lines.push("/** Border presets - auto-generated from tokens.json */");
    lines.push(`export type BorderPresetLevel = ${presets.map(p => `"${p}"`).join(" | ")};`);
    lines.push("");
  }

  if (config.rings) {
    const ringWidthLevels = Object.keys(config.rings.widths.tokens);
    const ringOffsetLevels = Object.keys(config.rings.offsets.tokens);

    lines.push("/** Ring width levels - auto-generated from tokens.json */");
    lines.push(`export type RingWidthLevel = ${ringWidthLevels.map(l => `"${l}"`).join(" | ")};`);
    lines.push("");
    lines.push("/** Ring offset levels - auto-generated from tokens.json */");
    lines.push(`export type RingOffsetLevel = ${ringOffsetLevels.map(l => `"${l}"`).join(" | ")};`);
    lines.push("");

    if (config.rings.colors) {
      const ringColorLevels = Object.keys(config.rings.colors.tokens);
      lines.push("/** Ring color levels - auto-generated from tokens.json */");
      lines.push(`export type RingColorLevel = ${ringColorLevels.map(l => `"${l}"`).join(" | ")};`);
      lines.push("");
    }
  }

  // Generate constant arrays
  lines.push("// ============================================");
  lines.push("// Constant arrays derived from tokens.json");
  lines.push("// ============================================");
  lines.push("");
  lines.push(`export const BORDER_WIDTH_LEVELS: readonly BorderWidthLevel[] = [${widthLevels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const BORDER_STYLE_TYPES: readonly BorderStyleType[] = [${styleTypes.map(t => `"${t}"`).join(", ")}] as const;`);

  if (config.semanticBorders) {
    const semanticBorders = Object.keys(config.semanticBorders.tokens);
    lines.push(`export const SEMANTIC_BORDER_TOKENS: readonly SemanticBorderToken[] = [${semanticBorders.map(s => `"${s}"`).join(", ")}] as const;`);
  }

  if (config.presets) {
    const presets = Object.keys(config.presets.tokens);
    lines.push(`export const BORDER_PRESET_LEVELS: readonly BorderPresetLevel[] = [${presets.map(p => `"${p}"`).join(", ")}] as const;`);
  }

  if (config.rings) {
    const ringWidthLevels = Object.keys(config.rings.widths.tokens);
    const ringOffsetLevels = Object.keys(config.rings.offsets.tokens);
    lines.push(`export const RING_WIDTH_LEVELS: readonly RingWidthLevel[] = [${ringWidthLevels.map(l => `"${l}"`).join(", ")}] as const;`);
    lines.push(`export const RING_OFFSET_LEVELS: readonly RingOffsetLevel[] = [${ringOffsetLevels.map(l => `"${l}"`).join(", ")}] as const;`);
    if (config.rings.colors) {
      const ringColorLevels = Object.keys(config.rings.colors.tokens);
      lines.push(`export const RING_COLOR_LEVELS: readonly RingColorLevel[] = [${ringColorLevels.map(l => `"${l}"`).join(", ")}] as const;`);
    }
  }
  lines.push("");

  // Generate value records
  lines.push("// ============================================");
  lines.push("// Token values");
  lines.push("// ============================================");
  lines.push("");

  for (const [categoryName, category] of Object.entries(config.categories)) {
    const constName = categoryName.split("-").map((s) => s.toUpperCase()).join("_") + "_VALUES";
    lines.push(`export const ${constName}: Record<${categoryName === "border-width" ? "BorderWidthLevel" : "BorderStyleType"}, string> = {`);
    for (const [name, { value, comment }] of Object.entries(category.tokens)) {
      const valueStr = typeof value === "string" ? `"${value}"` : value;
      const commentStr = comment ? ` // ${comment}` : "";
      lines.push(`  ${name}: ${valueStr},${commentStr}`);
    }
    lines.push("};");
    lines.push("");
  }

  if (config.rings) {
    lines.push("export const RING_WIDTH_VALUES: Record<RingWidthLevel, string> = {");
    for (const [name, { value }] of Object.entries(config.rings.widths.tokens)) {
      lines.push(`  ${name}: "${value}",`);
    }
    lines.push("};");
    lines.push("");

    lines.push("export const RING_OFFSET_VALUES: Record<RingOffsetLevel, string> = {");
    for (const [name, { value }] of Object.entries(config.rings.offsets.tokens)) {
      lines.push(`  ${name}: "${value}",`);
    }
    lines.push("};");
    lines.push("");

    if (config.rings.colors) {
      lines.push("export const RING_COLOR_VALUES: Record<RingColorLevel, string> = {");
      for (const [name, { value }] of Object.entries(config.rings.colors.tokens)) {
        lines.push(`  ${name}: "${value}",`);
      }
      lines.push("};");
      lines.push("");
    }
  }

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping borders (no tokens.json)");
} else {
  const ts = generateBordersTs(config);
  const scss = generateBordersScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ borders");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
