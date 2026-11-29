#!/usr/bin/env node
/**
 * Generate layout TypeScript and SCSS tokens from tokens.json.
 *
 * Layout tokens are static literals (no computation), so this generator is
 * a straight passthrough: it reads the JSON map and emits a parallel
 * TypeScript constant + SCSS map. Both consumers (JS/TS code using
 * `CONTAINER_BREAKPOINTS` and SCSS using `$container-breakpoints`) always
 * read the same values.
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

function generateLayoutScss(config) {
  const lines = [HEADER, ""];
  const bps = config.containerBreakpoints;

  lines.push("/// Layout tokens — container-query breakpoints.");
  lines.push("/// Derived from `tokens.json` via `_scripts/generate.mjs`.");
  lines.push("/// @group layout");
  lines.push("");

  // Base breakpoint map
  lines.push("/// Container-query breakpoints. Use with `@container (min-width: …)`.");
  lines.push("$container-breakpoints: (");
  for (const [level, value] of Object.entries(bps)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Paired max-width map for scoping the inverse range.
  lines.push("/// Adjacent upper bound for scoping rules BELOW a breakpoint.");
  lines.push("/// Subtracts 0.01rem so the min-width and max-width ranges are");
  lines.push("/// non-overlapping (one `@container` rule applies at a time).");
  lines.push("$container-breakpoints-max: (");
  for (const [level, value] of Object.entries(bps)) {
    lines.push(`  ${level}: calc(${value} - 0.01rem),`);
  }
  lines.push(") !default;");

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateLayoutTs(config) {
  const lines = [HEADER, ""];
  const bps = config.containerBreakpoints;
  const levels = Object.keys(bps);

  lines.push("// Container-query breakpoint tokens for responsive layout utilities.");
  lines.push("// These define the widths at which container-query-based responsive");
  lines.push("// classes (e.g. `u-grid-cols-sm-3`) take effect.");
  lines.push("");

  lines.push(
    `export const CONTAINER_BREAKPOINT_NAMES = [${levels
      .map((l) => `"${l}"`)
      .join(", ")}] as const;`,
  );
  lines.push("");
  lines.push(
    "export type ContainerBreakpoint = (typeof CONTAINER_BREAKPOINT_NAMES)[number];",
  );
  lines.push("");

  lines.push(
    "export const CONTAINER_BREAKPOINTS: Record<ContainerBreakpoint, string> = {",
  );
  for (const [level, value] of Object.entries(bps)) {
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
  console.log("  ⏭️  Skipping layout (no tokens.json)");
} else {
  const ts = generateLayoutTs(config);
  const scss = generateLayoutScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ layout");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
