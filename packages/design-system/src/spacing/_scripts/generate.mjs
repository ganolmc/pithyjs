#!/usr/bin/env node
/**
 * Generate spacing TypeScript and SCSS tokens from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";
import { computeBaseSpacing } from "../../tokens/scripts/utils/computation.mjs";
import { formatSpacing } from "../../tokens/scripts/utils/formatters.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

// ============================================
// Token Generation
// ============================================

function generateSpacingTokens(levels, scale) {
  const tokens = {};
  levels.forEach((level, i) => {
    const index = i + 1;
    const base = computeBaseSpacing(index, scale);
    const min = base * scale.minClampRatio;
    const max = base * scale.maxClampRatio;
    const fluid = `${Math.round(scale.fluidFactor * index * 100) / 100}cqw`;

    tokens[level] = {
      base: formatSpacing(base),
      min: formatSpacing(min),
      max: formatSpacing(max),
      fluid,
      clamp: `clamp(calc(${formatSpacing(min)} * var(--space-density-ratio, 1)), calc(${formatSpacing(base)} * var(--space-density-ratio, 1) + ${fluid}), calc(${formatSpacing(max)} * var(--space-density-ratio, 1)))`,
    };
  });
  return tokens;
}

// ============================================
// SCSS Generator
// ============================================

function generateSpacingScss(config) {
  const lines = [HEADER, ""];
  const defaultScale = config.scales[config.defaultScale];
  const tokens = generateSpacingTokens(config.levels, defaultScale);

  // Only output SCSS maps - structure stays in handwritten file
  lines.push("// Default spacing values (base rem values)");
  lines.push("$spacing-defaults: (");
  for (const [level, token] of Object.entries(tokens)) {
    lines.push(`  ${level}: ${token.base},`);
  }
  lines.push(") !default;");
  lines.push("");

  lines.push("// Density ratios");
  lines.push("$density-ratios: (");
  for (const [name, { ratio }] of Object.entries(config.densities)) {
    lines.push(`  ${name}: ${ratio},`);
  }
  lines.push(") !default;");
  lines.push("");

  lines.push("// Fluid token components");
  lines.push("$spacing-fluid: (");
  for (const [level, token] of Object.entries(tokens)) {
    lines.push(`  ${level}: (`);
    lines.push(`    base: ${token.base},`);
    lines.push(`    min: ${token.min},`);
    lines.push(`    max: ${token.max},`);
    lines.push(`    fluid: ${token.fluid},`);
    lines.push(`  ),`);
  }
  lines.push(") !default;");
  lines.push("");

  lines.push("// Semantic mappings");
  lines.push("$spacing-semantics: (");
  for (const [semantic, mapping] of Object.entries(config.semanticMappings)) {
    lines.push(`  ${semantic}: (horizontal: ${mapping.horizontal}, vertical: ${mapping.vertical}),`);
  }
  lines.push(") !default;");

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateSpacingTs(config) {
  const lines = [HEADER, ""];

  // Generate SPACING_LEVELS array first (used by types.ts)
  lines.push("/** Spacing levels - auto-generated from tokens.json */");
  lines.push(`export const SPACING_LEVELS = [${config.levels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push("export type SpacingLevel = (typeof SPACING_LEVELS)[number];");
  lines.push("");

  // Generate SEMANTIC_SPACINGS array
  const semanticKeys = Object.keys(config.semanticMappings);
  lines.push("/** Semantic spacing tokens - auto-generated from tokens.json */");
  lines.push(`export const SEMANTIC_SPACINGS = [${semanticKeys.map(k => `"${k}"`).join(", ")}] as const;`);
  lines.push("export type SemanticSpacing = (typeof SEMANTIC_SPACINGS)[number];");
  lines.push("");

  // Generate categorized semantic arrays
  if (config.semanticCategories) {
    for (const [category, tokens] of Object.entries(config.semanticCategories)) {
      const constName = `SEMANTIC_${category.toUpperCase()}`;
      lines.push(`/** Semantic ${category} tokens - auto-generated from tokens.json */`);
      lines.push(`export const ${constName} = [${tokens.map(k => `"${k}"`).join(", ")}] as const;`);
    }
    lines.push("");
  }

  // Generate SPACING_SIZES (includes '0')
  lines.push("/** Spacing sizes for utilities (includes '0') - auto-generated from tokens.json */");
  lines.push(`export const SPACING_SIZES = ["0", ${config.levels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push("export type SpacingSize = (typeof SPACING_SIZES)[number];");
  lines.push("");

  lines.push('import type { SpacingScale, DensityConfig, SemanticSpacingDefinition } from "../types";');
  lines.push("");

  lines.push("export const LEVEL_INDEX = {");
  config.levels.forEach((level, i) => lines.push(`  ${level}: ${i + 1},`));
  lines.push("} as const;");
  lines.push("");

  lines.push("export const scalePresets: Record<string, SpacingScale> = {");
  for (const [presetName, scale] of Object.entries(config.scales)) {
    lines.push(`  ${presetName}: {`);
    lines.push(`    baseSpace: ${scale.baseSpace},`);
    lines.push(`    scaleFactor: ${scale.scaleFactor},`);
    lines.push(`    minClampRatio: ${scale.minClampRatio},`);
    lines.push(`    maxClampRatio: ${scale.maxClampRatio},`);
    lines.push(`    fluidFactor: ${scale.fluidFactor},`);
    lines.push("  },");
  }
  lines.push("};");
  lines.push("");

  lines.push("export const densityPresets: Record<string, DensityConfig> = {");
  for (const [name, density] of Object.entries(config.densities)) {
    lines.push(`  ${name}: {`);
    lines.push(`    ratio: ${density.ratio},`);
    if (density.description) {
      lines.push(`    description: "${density.description}",`);
    }
    lines.push("  },");
  }
  lines.push("};");
  lines.push("");

  lines.push(`export const DEFAULT_SCALE = "${config.defaultScale}";`);
  lines.push(`export const DEFAULT_DENSITY = "${config.defaultDensity}";`);
  lines.push("");

  lines.push("export const defaultSemanticConfig: Record<string, SemanticSpacingDefinition> = {");
  for (const [semantic, mapping] of Object.entries(config.semanticMappings)) {
    lines.push(`  ${semantic}: { horizontal: "${mapping.horizontal}", vertical: "${mapping.vertical}" },`);
  }
  lines.push("};");
  lines.push("");

  const defaultScale = config.scales[config.defaultScale];
  const tokens = generateSpacingTokens(config.levels, defaultScale);

  lines.push("export const SPACING_TOKENS = {");
  for (const [level, token] of Object.entries(tokens)) {
    lines.push(`  ${level}: "${token.base}",`);
  }
  lines.push("} as const;");

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping spacing (no tokens.json)");
} else {
  const ts = generateSpacingTs(config);
  const scss = generateSpacingScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ spacing");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
