#!/usr/bin/env node
/**
 * Generate radius TypeScript and SCSS tokens from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";
import { computeRadius } from "../../tokens/scripts/utils/computation.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

// ============================================
// Token Generation
// ============================================

function generateRadiusTokens(levels, scale) {
  const tokens = {};
  levels.forEach((level, i) => {
    tokens[level] = `${computeRadius(i + 1, scale)}px`;
  });
  return tokens;
}

// ============================================
// SCSS Generator
// ============================================

function generateRadiusScss(config) {
  const lines = [HEADER, ""];

  // Output preset scale configs as SCSS maps
  lines.push("// Radius scale configurations");
  lines.push("$radius-scales: (");
  for (const [presetName, scale] of Object.entries(config.scales)) {
    lines.push(`  ${presetName}: (`);
    lines.push(`    base-radius: ${scale.baseRadius},`);
    lines.push(`    scale-factor: ${scale.scaleFactor},`);
    lines.push(`    max-radius: ${scale.maxRadius},`);
    lines.push(`    pill: ${scale.pill},`);
    lines.push(`  ),`);
  }
  lines.push(") !default;");
  lines.push("");

  // Output computed values for each preset
  lines.push("// Computed radius values per preset");
  lines.push("$radius-presets: (");
  for (const [presetName, scale] of Object.entries(config.scales)) {
    const tokens = generateRadiusTokens(config.levels, scale);
    lines.push(`  ${presetName}: (`);
    for (const [level, value] of Object.entries(tokens)) {
      lines.push(`    ${level}: ${value},`);
    }
    lines.push(`  ),`);
  }
  lines.push(") !default;");
  lines.push("");

  // Default values (for fallbacks)
  const defaultTokens = generateRadiusTokens(config.levels, config.scales[config.defaultScale]);
  lines.push("// Default radius values (from '${config.defaultScale}' preset)");
  lines.push("$radius-defaults: (");
  for (const [level, value] of Object.entries(defaultTokens)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateRadiusTs(config) {
  const lines = [HEADER, ""];

  // Constant arrays derived from JSON
  const levels = config.levels;
  const presetNames = Object.keys(config.scales);

  lines.push("// ============================================");
  lines.push("// Constant arrays (source of truth for types)");
  lines.push("// ============================================");
  lines.push("");
  lines.push(`export const RADIUS_LEVELS = [${levels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const RADIUS_SIZES = ["none", ${levels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const RADIUS_PRESETS = [${presetNames.map(p => `"${p}"`).join(", ")}] as const;`);
  lines.push("");

  lines.push("// ============================================");
  lines.push("// Derived types");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export type RadiusLevel = (typeof RADIUS_LEVELS)[number];");
  lines.push("export type RadiusSize = (typeof RADIUS_SIZES)[number];");
  lines.push("export type RadiusPreset = (typeof RADIUS_PRESETS)[number];");
  lines.push("");

  lines.push("// ============================================");
  lines.push("// Interfaces");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export interface RadiusScale {");
  lines.push("  baseRadius: number;");
  lines.push("  scaleFactor: number;");
  lines.push("  maxRadius: number;");
  lines.push("  pill: number;");
  lines.push("}");
  lines.push("");
  lines.push("export type RadiusTokens = Record<RadiusLevel, string>;");
  lines.push("");

  lines.push("// ============================================");
  lines.push("// Token values");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export const LEVEL_INDEX: Record<RadiusLevel, number> = {");
  config.levels.forEach((level, i) => lines.push(`  ${level}: ${i + 1},`));
  lines.push("};");
  lines.push("");

  lines.push("export const radiusPresets: Record<RadiusPreset, RadiusScale> = {");
  for (const [presetName, scale] of Object.entries(config.scales)) {
    lines.push(`  ${presetName}: {`);
    lines.push(`    baseRadius: ${scale.baseRadius},`);
    lines.push(`    scaleFactor: ${scale.scaleFactor},`);
    lines.push(`    maxRadius: ${scale.maxRadius},`);
    lines.push(`    pill: ${scale.pill},`);
    lines.push("  },");
  }
  lines.push("};");
  lines.push("");

  lines.push(`export const DEFAULT_PRESET: RadiusPreset = "${config.defaultScale}";`);
  lines.push("");

  const defaultTokens = generateRadiusTokens(config.levels, config.scales[config.defaultScale]);
  lines.push("export const RADIUS_TOKENS = {");
  for (const [level, value] of Object.entries(defaultTokens)) {
    lines.push(`  ${level}: "${value}",`);
  }
  lines.push("} as const;");

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping radius (no tokens.json)");
} else {
  const ts = generateRadiusTs(config);
  const scss = generateRadiusScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ radius");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
