#!/usr/bin/env node
/**
 * Generate shadows TypeScript and SCSS tokens from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";
import { computeShadow, computeInsetShadow } from "../../tokens/scripts/utils/computation.mjs";
import { formatShadow, formatInsetShadow } from "../../tokens/scripts/utils/formatters.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

// ============================================
// Token Generation
// ============================================

function generateShadowTokens(levels, base, ratios) {
  const tokens = {};
  levels.forEach((level, i) => {
    tokens[level] = formatShadow(computeShadow(i + 1, base, ratios));
  });
  return tokens;
}

function generateInsetShadowTokens(levels, insetConfig) {
  const tokens = {};
  levels.forEach((level, i) => {
    tokens[level] = formatInsetShadow(computeInsetShadow(i + 1, insetConfig));
  });
  return tokens;
}

// ============================================
// SCSS Generator
// ============================================

function generateShadowsScss(config) {
  const lines = [HEADER, ""];
  const defaultRatios = config.presets[config.defaultPreset];

  // Base values per mode
  lines.push("// Shadow base values");
  lines.push("$shadow-bases: (");
  for (const [mode, base] of Object.entries(config.bases)) {
    lines.push(`  ${mode}: (`);
    lines.push(`    color: (${base.color.join(", ")}),`);
    lines.push(`    blur: ${base.blur}px,`);
    lines.push(`    offset-y: ${base.offsetY}px,`);
    lines.push(`    offset-x: ${base.offsetX}px,`);
    lines.push(`    spread: ${base.spread}px,`);
    lines.push(`    opacity: ${base.opacity},`);
    lines.push(`  ),`);
  }
  lines.push(") !default;");
  lines.push("");

  // Ratio presets
  lines.push("// Shadow ratio presets");
  lines.push("$shadow-ratios: (");
  for (const [presetName, ratios] of Object.entries(config.presets)) {
    lines.push(`  ${presetName}: (`);
    lines.push(`    depth: ${ratios.depthRatio},`);
    lines.push(`    softness: ${ratios.softnessRatio},`);
    lines.push(`    spread: ${ratios.spreadRatio},`);
    lines.push(`    contrast: ${ratios.contrastRatio},`);
    lines.push(`  ),`);
  }
  lines.push(") !default;");
  lines.push("");

  // Computed shadow values (light mode, default preset)
  const lightTokens = generateShadowTokens(config.levels, config.bases.light, defaultRatios);
  lines.push("// Computed shadow values (light mode, '${config.defaultPreset}' preset)");
  lines.push("$shadow-defaults-light: (");
  for (const [level, value] of Object.entries(lightTokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Computed shadow values (dark mode, default preset)
  const darkTokens = generateShadowTokens(config.levels, config.bases.dark, defaultRatios);
  lines.push("// Computed shadow values (dark mode, '${config.defaultPreset}' preset)");
  lines.push("$shadow-defaults-dark: (");
  for (const [level, value] of Object.entries(darkTokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Inset shadow values (if defined)
  if (config.inset) {
    const insetLightTokens = generateInsetShadowTokens(config.levels, config.inset.light);
    lines.push("// Inset shadow values (light mode)");
    lines.push("$shadow-inset-light: (");
    for (const [level, value] of Object.entries(insetLightTokens)) {
      lines.push(`  ${level}: ${value},`);
    }
    lines.push(") !default;");
    lines.push("");

    const insetDarkTokens = generateInsetShadowTokens(config.levels, config.inset.dark);
    lines.push("// Inset shadow values (dark mode)");
    lines.push("$shadow-inset-dark: (");
    for (const [level, value] of Object.entries(insetDarkTokens)) {
      lines.push(`  ${level}: ${value},`);
    }
    lines.push(") !default;");
  }

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateShadowsTs(config) {
  const lines = [HEADER, ""];

  // Constant arrays derived from JSON
  const levels = config.levels;
  const presetNames = Object.keys(config.presets);

  lines.push("// ============================================");
  lines.push("// Constant arrays (source of truth for types)");
  lines.push("// ============================================");
  lines.push("");
  lines.push(`export const SHADOW_LEVELS = [${levels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const SHADOW_SIZES = ["none", ${levels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const SHADOW_PRESETS = [${presetNames.map(p => `"${p}"`).join(", ")}] as const;`);
  lines.push("");

  lines.push("// ============================================");
  lines.push("// Derived types");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export type ShadowLevel = (typeof SHADOW_LEVELS)[number];");
  lines.push("export type ShadowSize = (typeof SHADOW_SIZES)[number];");
  lines.push("export type ShadowPreset = (typeof SHADOW_PRESETS)[number];");
  lines.push("");

  lines.push("// ============================================");
  lines.push("// Interfaces");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export interface ShadowRatios {");
  lines.push("  depthRatio: number;");
  lines.push("  softnessRatio: number;");
  lines.push("  spreadRatio: number;");
  lines.push("  contrastRatio: number;");
  lines.push("}");
  lines.push("");
  lines.push("export interface ShadowBase {");
  lines.push("  color: [number, number, number];");
  lines.push("  blur: number;");
  lines.push("  offsetY: number;");
  lines.push("  offsetX: number;");
  lines.push("  spread: number;");
  lines.push("  opacity: number;");
  lines.push("}");
  lines.push("");
  lines.push("export type ShadowTokens = Record<ShadowLevel, string>;");
  lines.push("");

  lines.push("// ============================================");
  lines.push("// Token values");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export const LEVEL_INDEX: Record<ShadowLevel, number> = {");
  config.levels.forEach((level, i) => lines.push(`  ${level}: ${i + 1},`));
  lines.push("};");
  lines.push("");

  lines.push("export const defaultBase: Record<'light' | 'dark', ShadowBase> = {");
  for (const [mode, base] of Object.entries(config.bases)) {
    lines.push(`  ${mode}: {`);
    lines.push(`    color: [${base.color.join(", ")}],`);
    lines.push(`    blur: ${base.blur},`);
    lines.push(`    offsetY: ${base.offsetY},`);
    lines.push(`    offsetX: ${base.offsetX},`);
    lines.push(`    spread: ${base.spread},`);
    lines.push(`    opacity: ${base.opacity},`);
    lines.push("  },");
  }
  lines.push("};");
  lines.push("");

  lines.push("export const shadowPresets: Record<ShadowPreset, ShadowRatios> = {");
  for (const [presetName, ratios] of Object.entries(config.presets)) {
    lines.push(`  ${presetName}: {`);
    lines.push(`    depthRatio: ${ratios.depthRatio},`);
    lines.push(`    softnessRatio: ${ratios.softnessRatio},`);
    lines.push(`    spreadRatio: ${ratios.spreadRatio},`);
    lines.push(`    contrastRatio: ${ratios.contrastRatio},`);
    lines.push("  },");
  }
  lines.push("};");
  lines.push("");

  lines.push(`export const DEFAULT_PRESET: ShadowPreset = "${config.defaultPreset}";`);
  lines.push("");

  const defaultRatios = config.presets[config.defaultPreset];
  const lightTokens = generateShadowTokens(config.levels, config.bases.light, defaultRatios);
  const darkTokens = generateShadowTokens(config.levels, config.bases.dark, defaultRatios);

  lines.push("export const SHADOW_TOKENS_LIGHT = {");
  for (const [level, value] of Object.entries(lightTokens)) {
    lines.push(`  ${level}: "${value}",`);
  }
  lines.push("} as const;");
  lines.push("");

  lines.push("export const SHADOW_TOKENS_DARK = {");
  for (const [level, value] of Object.entries(darkTokens)) {
    lines.push(`  ${level}: "${value}",`);
  }
  lines.push("} as const;");

  // Inset shadow tokens (if defined)
  if (config.inset) {
    lines.push("");
    const insetLightTokens = generateInsetShadowTokens(config.levels, config.inset.light);
    lines.push("export const SHADOW_INSET_LIGHT = {");
    for (const [level, value] of Object.entries(insetLightTokens)) {
      lines.push(`  ${level}: "${value}",`);
    }
    lines.push("} as const;");
    lines.push("");

    const insetDarkTokens = generateInsetShadowTokens(config.levels, config.inset.dark);
    lines.push("export const SHADOW_INSET_DARK = {");
    for (const [level, value] of Object.entries(insetDarkTokens)) {
      lines.push(`  ${level}: "${value}",`);
    }
    lines.push("} as const;");
  }

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping shadows (no tokens.json)");
} else {
  const ts = generateShadowsTs(config);
  const scss = generateShadowsScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ shadows");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
