#!/usr/bin/env node
/**
 * Generate a11y TypeScript and SCSS tokens from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

// ============================================
// Helper: Convert kebab-case to camelCase
// ============================================

function toCamelCase(str) {
  return str.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

// ============================================
// SCSS Generator
// ============================================

function generateA11yScss(config) {
  const lines = [HEADER, ""];

  // Generate SCSS maps for each category
  for (const [categoryName, category] of Object.entries(config)) {
    if (typeof category !== 'object' || !category.tokens) continue;

    const mapName = categoryName.replace(/-/g, "-");
    lines.push(`// ${categoryName} tokens`);
    lines.push(`$a11y-${mapName}: (`);
    for (const [name, token] of Object.entries(category.tokens)) {
      const value = typeof token === 'object' ? token.value : token;
      lines.push(`  "${name}": ${value},`);
    }
    lines.push(") !default;");
    lines.push("");
  }

  // Generate presets map
  if (config.presets) {
    lines.push("// Presets");
    lines.push("$a11y-presets: (");
    for (const [name, preset] of Object.entries(config.presets)) {
      lines.push(`  "${name}": (`);
      lines.push(`    "controlSize": "${preset.controlSize}",`);
      lines.push(`    "focusMode": "${preset.focusMode}",`);
      lines.push(`  ),`);
    }
    lines.push(") !default;");
    lines.push("");
    lines.push(`$a11y-default-preset: "${config.defaultPreset}" !default;`);
  }

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateA11yTs(config) {
  const lines = [HEADER, ""];

  // Generate types from token keys
  lines.push("// ============================================");
  lines.push("// Types - auto-generated from tokens.json");
  lines.push("// ============================================");
  lines.push("");

  // ControlSize type from control token keys with size suffix
  const controlSizes = ['sm', 'md', 'lg'];
  lines.push("/** Control size variants */");
  lines.push(`export type ControlSize = ${controlSizes.map(s => `"${s}"`).join(" | ")};`);
  lines.push("");

  // FocusMode type
  lines.push("/** Focus ring visibility mode */");
  lines.push('export type FocusMode = "auto" | "always";');
  lines.push("");

  // A11yPreset type from presets keys
  if (config.presets) {
    const presetNames = Object.keys(config.presets);
    lines.push("/** Available a11y presets */");
    lines.push(`export type A11yPreset = ${presetNames.map(p => `"${p}"`).join(" | ")};`);
    lines.push("");
  }

  // InteractionState type from state token keys
  if (config.state?.tokens) {
    const stateKeys = Object.keys(config.state.tokens)
      .map(k => k.replace(/-opacity$/, '').replace(/-surface$/, ''))
      .filter((v, i, a) => a.indexOf(v) === i); // unique
    lines.push("/** Interaction state types */");
    lines.push(`export type InteractionState = ${stateKeys.map(s => `"${s}"`).join(" | ")};`);
    lines.push("");
  }

  // Generate CSS variable name constants
  lines.push("// ============================================");
  lines.push("// CSS Variable Names - auto-generated from tokens.json");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export const A11Y_CSS_VARS = {");

  for (const [categoryName, category] of Object.entries(config)) {
    if (typeof category !== 'object' || !category.tokens) continue;

    const prefix = category.cssPrefix || `--${categoryName}-`;
    lines.push(`  // ${categoryName}`);

    for (const [tokenName, token] of Object.entries(category.tokens)) {
      const camelName = toCamelCase(`${categoryName}-${tokenName}`);
      const cssVarName = `${prefix}${tokenName}`;
      lines.push(`  ${camelName}: "${cssVarName}",`);
    }
  }

  lines.push("} as const;");
  lines.push("");

  // Generate token value constants
  lines.push("// ============================================");
  lines.push("// Token Values - auto-generated from tokens.json");
  lines.push("// ============================================");
  lines.push("");

  for (const [categoryName, category] of Object.entries(config)) {
    if (typeof category !== 'object' || !category.tokens) continue;

    const constName = categoryName.toUpperCase().replace(/-/g, "_") + "_TOKENS";
    lines.push(`export const ${constName} = {`);

    for (const [tokenName, token] of Object.entries(category.tokens)) {
      const value = typeof token === 'object' ? token.value : token;
      const valueStr = typeof value === 'string' ? `"${value}"` : value;
      const camelName = toCamelCase(tokenName);
      lines.push(`  "${tokenName}": ${valueStr},`);
    }

    lines.push("} as const;");
    lines.push("");
  }

  // Generate presets
  if (config.presets) {
    lines.push("export const A11Y_PRESETS = {");
    for (const [name, preset] of Object.entries(config.presets)) {
      lines.push(`  ${name}: {`);
      lines.push(`    description: "${preset.description}",`);
      lines.push(`    controlSize: "${preset.controlSize}" as ControlSize,`);
      lines.push(`    focusMode: "${preset.focusMode}" as FocusMode,`);
      lines.push(`  },`);
    }
    lines.push("} as const;");
    lines.push("");

    lines.push(`export const DEFAULT_PRESET: A11yPreset = "${config.defaultPreset}";`);
    lines.push("");
  }

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping a11y (no tokens.json)");
} else {
  const ts = generateA11yTs(config);
  const scss = generateA11yScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ a11y");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
