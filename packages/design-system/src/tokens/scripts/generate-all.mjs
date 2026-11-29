#!/usr/bin/env node
/** @codex
{
  "id": "pithy.design-system.tokens.generate",
  "title": "Token Generation Orchestrator",
  "category": "runtime"
}
*/

/**
 * Generate TypeScript and SCSS tokens from JSON files
 * Single source of truth: {module}/tokens.json
 *
 * This thin orchestrator delegates to per-module generation scripts.
 */

const MODULES = ["a11y", "borders", "colors", "iconography", "layout", "motion", "radius", "shadows", "spacing", "typography"];

/**
 * Generators that do not follow the `{module}/_scripts/generate.mjs` +
 * `tokens.json` convention, because their source of truth is TypeScript rather
 * than JSON.
 *
 * Ordering is load-bearing, so these run after MODULES. The colour theme
 * generator takes its VALUES from `default-theme.ts`, but it derives WHICH
 * tokens and states get static variants from `STATE_VARIANT_TOKENS` and
 * `COLOR_STATES` in `colors/_generated/tokens.ts` — which the colours module's
 * own `generate.mjs` writes from `tokens.json` earlier in this run. Run out of
 * order against a stale `_generated/tokens.ts` and the theme sheets are emitted
 * against the previous token list.
 */
const EXTRA_GENERATORS = ["../../colors/_scripts/generate-theme-scss.mjs"];

console.log("🔧 Generating design tokens...\n");

const failed = [];

for (const mod of MODULES) {
  try {
    await import(`../../${mod}/_scripts/generate.mjs`);
  } catch (error) {
    if (error.code === "ERR_MODULE_NOT_FOUND") {
      console.log(`  ⏭️  Skipping ${mod} (no generation script)`);
    } else {
      console.error(`  ❌ Error processing ${mod}:`, error.message);
      failed.push(mod);
    }
  }
}

for (const script of EXTRA_GENERATORS) {
  try {
    await import(script);
  } catch (error) {
    console.error(`  ❌ Error processing ${script}:`, error.message);
    failed.push(script);
  }
}

if (failed.length > 0) {
  console.error(`\n❌ Token generation failed for: ${failed.join(", ")}`);
  process.exit(1);
}

console.log("\n📊 Token generation complete!");
