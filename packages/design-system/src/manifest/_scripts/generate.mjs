#!/usr/bin/env node
/** @codex
{
  "id": "pithy.design-system.manifest.generate",
  "title": "Design System Manifest Codegen",
  "category": "runtime"
}
*/

/**
 * Generate the typed DESIGN_SYSTEM_MANIFEST from every module's tokens.json.
 *
 * Single source of truth: packages/design-system/src/{module}/tokens.json
 * Output (committed):     packages/design-system/src/manifest/_generated/manifest.ts
 *
 * Mirrors the ui-kit `scripts/sync-registry.ts` pattern: the generated file is
 * committed so the package builds without running this script, and a CI drift
 * gate (`quality-gates.yml`) re-runs the script and fails if `git diff` is
 * non-empty.
 *
 * This file is only the file-writing shell — all discovery + derivation logic
 * lives in the side-effect-free `lib.mjs` (shared verbatim with the test).
 * Modules are DISCOVERED by scanning for `src/{module}/tokens.json` (no hand-hardcoded
 * module list); each module's settable surface is derived FROM the JSON. A new
 * themeable module that `deriveModule()` doesn't understand throws (it is not in
 * `PRESENTATIONAL`), so silent gaps fail the build rather than the drift gate.
 *
 * To add a module/preset: edit its tokens.json → run this script → commit.
 *
 * Usage: node src/manifest/_scripts/generate.mjs
 */

import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManifest } from './lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// packages/design-system/src/manifest/_scripts → packages/design-system/src
const SRC_DIR = join(__dirname, '..', '..');
const OUT_FILE = join(__dirname, '..', '_generated', 'manifest.ts');

/**
 * Serialize the manifest to the committed TypeScript artifact.
 * @param {import('../types').DesignSystemManifest} manifest
 * @returns {string}
 */
function formatManifest(manifest) {
	const json = JSON.stringify(manifest, null, '\t');
	return `/** @codex
{
  "id": "pithy.design-system.manifest.generated",
  "title": "Design System Manifest (generated)",
  "category": "types"
}
*/

/**
 * AUTO-GENERATED — DO NOT EDIT BY HAND.
 *
 * Source of truth: packages/design-system/src/{module}/tokens.json
 * Generator:       packages/design-system/src/manifest/_scripts/generate.mjs
 * Regenerate:      pnpm --filter @pithyjs/design-system run sync-manifest
 *
 * A CI drift gate (quality-gates.yml) fails the build if this file is out of
 * sync with the source tokens.json files.
 */

import type { DesignSystemManifest } from '../types';

/**
 * The complete design-system theming manifest — every module's settable knobs
 * (presets, base scalars, color tokens, allowed values), aggregated from the
 * per-module \`tokens.json\` source of truth.
 *
 * @see {@link DesignSystemManifest}
 */
export const DESIGN_SYSTEM_MANIFEST: DesignSystemManifest = ${json};
`;
}

const manifest = buildManifest(SRC_DIR);
writeFileSync(OUT_FILE, formatManifest(manifest), 'utf8');
console.log(
	`[sync-manifest] wrote ${manifest.moduleNames.length} modules: ${manifest.moduleNames.join(', ')}`
);
