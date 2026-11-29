#!/usr/bin/env node
/**
 * Generate typography TypeScript, SCSS tokens, and CSS variables from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { writeFileSync } from "fs";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

/**
 * Convert camelCase to SCREAMING_SNAKE_CASE
 */
function toScreamingSnake(str) {
  return str.replace(/([A-Z])/g, "_$1").toUpperCase().replace(/^_/, "");
}

/**
 * Pluralize a word correctly
 */
function pluralize(str) {
  if (str.endsWith("y") && !/[aeiou]y$/i.test(str)) {
    return str.slice(0, -1) + "ies";
  }
  if (str.endsWith("s") || str.endsWith("x") || str.endsWith("ch") || str.endsWith("sh")) {
    return str + "es";
  }
  return str + "s";
}

/**
 * Convert camelCase to kebab-case
 */
function toKebab(str) {
  return str.replace(/([A-Z])/g, "-$1").toLowerCase();
}

/**
 * Convert camelCase to PascalCase
 */
function toPascal(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// ============================================
// SCSS Generator
// ============================================

/**
 * Metadata-only keys that don't represent token values
 */
const META_KEYS = new Set(["description", "comment"]);

/**
 * Get the value-bearing property keys from a token object
 */
function getCompositeKeys(data) {
  return Object.keys(data).filter((k) => !META_KEYS.has(k));
}

function generateTypographyScss(config) {
  const lines = [HEADER, ""];

  // Generate each category as SCSS map/list
  for (const [categoryName, category] of Object.entries(config)) {
    if (categoryName === "module") continue;
    if (!category.tokens) continue;

    const kebabName = toKebab(categoryName);
    const pluralKebabName = toKebab(pluralize(categoryName));
    const tokens = Object.entries(category.tokens);

    // Generate SCSS map with values
    lines.push(`// ${category.description || categoryName}`);
    lines.push(`$${pluralKebabName}: (`);
    for (const [name, data] of tokens) {
      if (data.value !== undefined) {
        const valueStr = typeof data.value === "string" ? data.value : data.value;
        const comment = data.comment ? ` // ${data.comment}` : "";
        lines.push(`  "${name}": ${valueStr},${comment}`);
      } else {
        // Check for composite tokens (structured properties beyond meta keys)
        const propKeys = getCompositeKeys(data);
        if (propKeys.length > 0) {
          const props = propKeys.map((k) => `${toKebab(k)}: ${data[k]}`).join(", ");
          lines.push(`  "${name}": (${props}),`);
        } else {
          lines.push(`  "${name}": "${name}",`);
        }
      }
    }
    lines.push(") !default;");
    lines.push("");

    // Generate list of keys for iteration
    lines.push(`$${kebabName}-keys: (${tokens.map(([name]) => `"${name}"`).join(", ")}) !default;`);
    lines.push("");
  }

  return lines.join("\n");
}

// ============================================
// CSS Variables Generator
// ============================================

function generateCssVariables(config) {
  const css = config.cssVariables;
  if (!css) return null;

  const lines = [
    "/**",
    " * Typography Design Tokens",
    " * ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY",
    " * Source: tokens.json",
    " * Run: pnpm generate:tokens",
    " *",
    " * CSS custom properties that define typography values.",
    " * These are set by the typography manager at runtime.",
    " *",
    " * Token Naming Convention:",
    " * - Base: --base-{property}",
    " * - Font families: --font-family-{role}",
    " * - Font sizes: --font-size-{token}",
    " * - Line heights: --line-height-{token}",
    " * - Letter spacing: --{role}-letter-spacing",
    " */",
    "",
    ":root {",
  ];

  // Base metrics
  lines.push("  /* ============================================");
  lines.push("     BASE METRICS");
  lines.push("     ============================================ */");
  lines.push("");
  lines.push(`  --base-font-size: ${css.base.fontSize};`);
  lines.push(`  --base-line-height: ${css.base.lineHeight};`);
  lines.push("");

  // Font families
  lines.push("  /* ============================================");
  lines.push("     FONT FAMILIES");
  lines.push("     ============================================ */");
  lines.push("");
  for (const [name, value] of Object.entries(css.fontFamilyDefaults)) {
    lines.push(`  --font-family-${name}: ${value};`);
  }
  lines.push("");

  // Font sizes (from fontSize tokens + heading sizes)
  lines.push("  /* ============================================");
  lines.push("     FONT SIZES");
  lines.push("     ============================================ */");
  lines.push("");
  lines.push("  /* Body sizes */");
  // Use 'base' as 'body'
  if (config.fontSize?.tokens?.base) {
    lines.push(`  --font-size-body: ${config.fontSize.tokens.base.value};`);
  }
  // Add utility sizes
  for (const [name, data] of Object.entries(config.fontSize?.tokens || {})) {
    if (name !== "base") {
      lines.push(`  --font-size-${name}: ${data.value};`);
    }
  }
  lines.push("");
  lines.push("  /* Headings (fluid by default) */");
  for (const [name, value] of Object.entries(css.headingSize)) {
    lines.push(`  --font-size-${name}: ${value};`);
  }
  lines.push("");

  // Line heights
  lines.push("  /* ============================================");
  lines.push("     LINE HEIGHTS");
  lines.push("     ============================================ */");
  lines.push("");
  // Body line height
  if (config.lineHeight?.tokens?.normal) {
    lines.push(`  --line-height-body: ${config.lineHeight.tokens.normal.value};`);
  }
  // Size-specific line heights (from fontSize tokens)
  lines.push("");
  lines.push("  /* Size-specific line heights */");
  for (const [name, data] of Object.entries(config.fontSize?.tokens || {})) {
    if (data.lineHeight !== undefined && name !== "base") {
      lines.push(`  --line-height-${name}: ${data.lineHeight};`);
    }
  }
  lines.push("");
  lines.push("  /* Headings */");
  // Heading line heights
  for (const [name, value] of Object.entries(css.headingLineHeight)) {
    lines.push(`  --line-height-${name}: ${value};`);
  }
  lines.push("");

  // Letter spacing
  lines.push("  /* ============================================");
  lines.push("     LETTER SPACING");
  lines.push("     ============================================ */");
  lines.push("");
  for (const [name, value] of Object.entries(css.contextLetterSpacing)) {
    lines.push(`  --${name}-letter-spacing: ${value};`);
  }
  lines.push("");

  // Inline code (em-based sizing so code scales with parent text)
  if (config.inlineCode?.tokens) {
    lines.push("  /* ============================================");
    lines.push("     INLINE CODE");
    lines.push("     ============================================ */");
    lines.push("");
    for (const [name, data] of Object.entries(config.inlineCode.tokens)) {
      if (data.value !== undefined) {
        lines.push(`  --inline-code-${name}: ${data.value};`);
      }
    }
    lines.push("");
  }

  // Text wrapping
  lines.push("  /* ============================================");
  lines.push("     TEXT WRAPPING");
  lines.push("     ============================================ */");
  lines.push("");
  for (const [name, value] of Object.entries(css.contextTextWrap)) {
    lines.push(`  --text-wrap-${name}: ${value};`);
  }
  lines.push("");

  // Font weights (all weights from token config)
  lines.push("  /* ============================================");
  lines.push("     FONT WEIGHTS");
  lines.push("     ============================================ */");
  lines.push("");
  if (config.fontWeight?.tokens) {
    for (const [name, token] of Object.entries(config.fontWeight.tokens)) {
      lines.push(`  --font-weight-${name}: ${token.value};`);
    }
  }
  lines.push("");

  // OpenType features
  lines.push("  /* ============================================");
  lines.push("     OPENTYPE FEATURES");
  lines.push("     ============================================ */");
  lines.push("");
  lines.push("  /* Global font feature settings */");
  lines.push(`  --font-feature-settings: ${css.opentype.fontFeatureSettings};`);
  lines.push("");
  lines.push("  /* Heading-specific features (for small caps, etc.) */");
  lines.push(`  --heading-font-feature-settings: ${css.opentype.headingFontFeatureSettings};`);
  lines.push(`  --heading-font-variant-caps: ${css.opentype.headingFontVariantCaps};`);
  lines.push("");
  lines.push("  /* Body-specific features */");
  lines.push(`  --body-font-feature-settings: ${css.opentype.bodyFontFeatureSettings};`);
  lines.push("");
  lines.push("  /* Font variant properties */");
  lines.push(`  --font-variant-caps: ${css.opentype.fontVariantCaps};`);
  lines.push(`  --font-variant-numeric: ${css.opentype.fontVariantNumeric};`);

  lines.push("}");
  lines.push("");

  return lines.join("\n");
}

// ============================================
// TypeScript Generator
// ============================================

function generateTypographyTs(config) {
  const lines = [HEADER, ""];

  lines.push("// ============================================");
  lines.push("// Types - auto-generated from tokens.json");
  lines.push("// ============================================");
  lines.push("");

  // Generate types for each category
  for (const [categoryName, category] of Object.entries(config)) {
    if (categoryName === "module") continue;
    if (!category.tokens) continue;

    const typeName = toPascal(categoryName);
    const tokens = Object.keys(category.tokens);

    lines.push(`/** ${category.description || categoryName} - auto-generated from tokens.json */`);
    lines.push(`export type ${typeName} = ${tokens.map(t => `"${t}"`).join(" | ")};`);
    lines.push("");
  }

  lines.push("// ============================================");
  lines.push("// Constant arrays derived from tokens.json");
  lines.push("// ============================================");
  lines.push("");

  // Generate arrays for each category
  for (const [categoryName, category] of Object.entries(config)) {
    if (categoryName === "module") continue;
    if (!category.tokens) continue;

    const constName = toScreamingSnake(pluralize(categoryName));
    const typeName = toPascal(categoryName);
    const tokens = Object.keys(category.tokens);

    lines.push(`export const ${constName}: readonly ${typeName}[] = [${tokens.map(t => `"${t}"`).join(", ")}] as const;`);
  }
  lines.push("");

  lines.push("// ============================================");
  lines.push("// Token values (where applicable)");
  lines.push("// ============================================");
  lines.push("");

  // Generate value records for each category
  for (const [categoryName, category] of Object.entries(config)) {
    if (categoryName === "module") continue;
    if (!category.tokens) continue;

    const tokens = Object.entries(category.tokens);
    const hasValues = tokens.some(([, data]) => data.value !== undefined);

    if (hasValues) {
      // Check if tokens carry extra properties beyond value + meta keys
      const hasExtras = tokens.some(([, data]) => {
        const extras = getCompositeKeys(data).filter((k) => k !== "value");
        return extras.length > 0;
      });

      const constName = toScreamingSnake(categoryName) + "_VALUES";
      const typeName = toPascal(categoryName);

      if (hasExtras) {
        // Composite value record (value + extra properties)
        const interfaceName = `${typeName}Value`;
        const tokensWithValue = tokens.filter(([, data]) => data.value !== undefined);

        // Derive interface shape from the token with the most composite keys
        const allPropKeys = new Set();
        for (const [, data] of tokensWithValue) {
          for (const k of getCompositeKeys(data)) {
            allPropKeys.add(k);
          }
        }
        const propKeys = [...allPropKeys];

        // Determine types from first token that has each key
        const propTypes = {};
        for (const key of propKeys) {
          for (const [, data] of tokensWithValue) {
            if (data[key] !== undefined) {
              propTypes[key] = typeof data[key] === "number" ? "number" : "string";
              break;
            }
          }
        }

        // Emit interface
        lines.push(`export interface ${interfaceName} {`);
        for (const key of propKeys) {
          lines.push(`  readonly ${key}: ${propTypes[key]};`);
        }
        lines.push("}");
        lines.push("");

        // Emit values record
        lines.push(`export const ${constName}: Record<${typeName}, ${interfaceName}> = {`);
        for (const [name, data] of tokensWithValue) {
          const props = propKeys
            .map((k) => {
              const v = data[k];
              if (v === undefined) return null;
              return `${k}: ${typeof v === "string" ? `"${v}"` : v}`;
            })
            .filter(Boolean)
            .join(", ");
          const comment = data.comment ? ` // ${data.comment}` : "";
          lines.push(`  "${name}": { ${props} },${comment}`);
        }
        lines.push("};");
        lines.push("");
      } else {
        // Simple value record (value only)
        const valueTypes = tokens
          .filter(([, data]) => data.value !== undefined)
          .map(([, data]) => typeof data.value);
        const valueType = valueTypes.includes("number") && !valueTypes.includes("string")
          ? "number"
          : "string";

        lines.push(`export const ${constName}: Record<${typeName}, ${valueType}> = {`);
        for (const [name, data] of tokens) {
          if (data.value !== undefined) {
            const valueStr = typeof data.value === "string" ? `"${data.value}"` : data.value;
            const comment = data.comment ? ` // ${data.comment}` : "";
            lines.push(`  "${name}": ${valueStr},${comment}`);
          }
        }
        lines.push("};");
        lines.push("");
      }

      continue;
    }

    // Categories without value: composite (structured) tokens only
    const compositeTokens = tokens.filter(
      ([, data]) => getCompositeKeys(data).length > 0
    );
    if (compositeTokens.length === 0) continue;

    const typeName = toPascal(categoryName);
    const constName = toScreamingSnake(categoryName) + "_VALUES";
    const interfaceName = `${typeName}Value`;

    // Derive interface shape from first composite token
    const sampleData = compositeTokens[0][1];
    const propKeys = getCompositeKeys(sampleData);

    // Emit interface
    lines.push(`export interface ${interfaceName} {`);
    for (const key of propKeys) {
      const propType = typeof sampleData[key] === "number" ? "number" : "string";
      lines.push(`  readonly ${key}: ${propType};`);
    }
    lines.push("}");
    lines.push("");

    // Emit values record
    lines.push(`export const ${constName}: Record<${typeName}, ${interfaceName}> = {`);
    for (const [name, data] of compositeTokens) {
      const props = propKeys
        .map((k) => {
          const v = data[k];
          return `${k}: ${typeof v === "string" ? `"${v}"` : v}`;
        })
        .join(", ");
      lines.push(`  "${name}": { ${props} },`);
    }
    lines.push("};");
    lines.push("");
  }

  // ============================================
  // Backward-compatible aliases
  // ============================================
  lines.push("// ============================================");
  lines.push("// Backward-compatible aliases");
  lines.push("// ============================================");
  lines.push("");
  lines.push("/** @deprecated Use SPACING_VALUES instead */");
  lines.push("export const SPACING_TOKENS = SPACING_VALUES;");
  lines.push("");
  lines.push("/** @deprecated Use FONT_WEIGHT_VALUES instead */");
  lines.push("export const FONT_WEIGHT_TOKENS = FONT_WEIGHT_VALUES;");
  lines.push("");

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping typography (no tokens.json)");
} else {
  const ts = generateTypographyTs(config);
  const scss = generateTypographyScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ typography");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);

  // Generate CSS variables file
  const cssVars = generateCssVariables(config);
  if (cssVars) {
    const generatedDir = join(moduleDir, "_generated");
    const cssVarsPath = join(generatedDir, "_css-variables.scss");
    writeFileSync(cssVarsPath, cssVars, "utf-8");
    console.log(`     → ${cssVarsPath}`);
  }
}
