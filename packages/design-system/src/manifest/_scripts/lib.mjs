/** @codex
{
  "id": "pithy.design-system.manifest.lib",
  "title": "Design System Manifest — build lib (pure)",
  "category": "runtime"
}
*/

/**
 * Pure, side-effect-free building blocks for the design-system manifest.
 *
 * Split out from `generate.mjs` (which has the file-writing side effect) so that
 * BOTH the generator AND `tests/manifest.test.ts` import the SAME discovery +
 * derivation logic — no copy-paste that can silently drift (Copilot and human
 * review of PR-A).
 *
 * Reuses the existing token I/O helpers in `tokens/scripts/utils/io.mjs`
 * (`readTokensJson` validates the JSON; `getModuleDir` joins paths) rather than
 * re-implementing reads + existence checks.
 */

import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readTokensJson, getModuleDir } from '../../tokens/scripts/utils/io.mjs';

/** Manifest schema version — bump when the manifest *shape* (types) changes. */
export const MANIFEST_VERSION = 1;

/**
 * Modules that are INTENTIONALLY non-themeable (presentational only). A module
 * here is allowed to derive zero settable knobs; any module NOT listed here that
 * derives zero knobs is treated as a generator gap and throws (see
 * {@link buildManifest}). This makes "we forgot to teach the generator about a
 * new module" a hard failure instead of a silent `themeable:false` entry.
 */
export const PRESENTATIONAL = new Set(['layout']);

/**
 * Discover every module directory under `srcDir` that has a `tokens.json`,
 * sorted alphabetically. Uses `existsSync` (no `statSync`-in-`try/catch`).
 * @param {string} srcDir absolute path to `packages/design-system/src`
 * @returns {string[]} module names
 */
export function discoverModules(srcDir) {
	return readdirSync(srcDir, { withFileTypes: true })
		.filter(
			(e) => e.isDirectory() && existsSync(join(srcDir, e.name, 'tokens.json'))
		)
		.map((e) => e.name)
		.sort();
}

/**
 * Resolve a module's declared default preset by NAME and return the preset
 * object. Throws on an unknown reference so a typo'd / changed `defaultPreset`
 * fails the generator loudly instead of silently emitting the wrong (or null)
 * default. Returns `null` when the module declares no `defaultPreset`.
 * @param {string} module
 * @param {Record<string, any>} t parsed tokens.json
 * @returns {Record<string, any> | null}
 */
export function resolveDefaultPreset(module, t) {
	const name = t.defaultPreset;
	if (name == null) return null;
	const preset = t.presets?.[name];
	if (preset === undefined) {
		throw new Error(
			`[sync-manifest] ${module}: defaultPreset "${name}" not found in presets [${Object.keys(
				t.presets ?? {}
			).join(', ')}]`
		);
	}
	return preset;
}

/**
 * Build a preset knob from a tokens.json that exposes `presets`/`scales` +
 * a `default{Preset,Scale,Density}` name. Throws if the default name does not
 * reference one of the available presets (same loud-failure rationale as
 * {@link resolveDefaultPreset}).
 * @param {string} knob
 * @param {unknown} presetsObj  object whose keys are preset names (or {tokens:{...}})
 * @param {string|null} def
 * @returns {import('../types').KnobPreset | null}
 */
export function presetKnob(knob, presetsObj, def) {
	if (!presetsObj || typeof presetsObj !== 'object') return null;
	// `borders` wraps its presets under a `tokens` key (with a sibling
	// `description` meta key to ignore); other modules (a11y, motion, …) expose
	// `presets` as a plain { name: preset } object. Handle both shapes.
	const source = 'tokens' in presetsObj ? presetsObj.tokens : presetsObj;
	const names = Object.keys(source).filter((k) => k !== 'description');
	if (names.length === 0) return null;
	if (def != null && !names.includes(def)) {
		throw new Error(
			`[sync-manifest] preset knob "${knob}": default "${def}" is not one of [${names.join(', ')}]`
		);
	}
	return { knob, kind: 'preset', presets: names, default: def ?? null };
}

/**
 * Derive the manifest entry for a single module from its parsed tokens.json.
 * @param {string} module
 * @param {Record<string, any>} t  parsed tokens.json
 * @returns {import('../types').TokenModule}
 */
export function deriveModule(module, t) {
	/** @type {import('../types').KnobPreset[]} */
	const presets = [];
	/** @type {import('../types').KnobScalar[]} */
	const scalars = [];
	/** @type {import('../types').ColorTokenMeta[]} */
	const colorTokens = [];
	/** @type {string[]} */
	let colorStates = [];

	// --- colors: per-token themeable ----------------------------------------
	if (module === 'colors') {
		const cats = t.colorTokens?.categories ?? {};
		const stateVariant = new Set(t.stateVariantTokens?.tokens ?? []);
		for (const [category, def] of Object.entries(cats)) {
			for (const name of def.tokens ?? []) {
				colorTokens.push({
					name,
					category,
					hasStateVariants: stateVariant.has(name),
				});
			}
		}
		colorStates = [...(t.colorStates?.tokens ?? [])];
	}

	// --- preset / scale knobs (derived scales + flat presets) ---------------
	// radius/shadows: `scales`|`presets` + default{Scale,Preset}
	const radiusScale = presetKnob('preset', t.scales, t.defaultScale ?? null);
	const genericPreset = presetKnob('preset', t.presets, t.defaultPreset ?? null);
	if (module === 'radius' && radiusScale) presets.push(radiusScale);
	if (
		(module === 'shadows' ||
			module === 'iconography' ||
			module === 'motion' ||
			module === 'borders' ||
			// a11y exposes a `preset` bundle (default/strict/compact via
			// A11yManager.setPreset) IN ADDITION to its controlSize/focusMode
			// scalars below, so surface it as a preset knob too.
			module === 'a11y') &&
		genericPreset
	) {
		presets.push(genericPreset);
	}

	// spacing: scale preset + density enum scalar
	if (module === 'spacing') {
		const scale = presetKnob('preset', t.scales, t.defaultScale ?? null);
		if (scale) presets.push(scale);
		const densities = Object.keys(t.densities ?? {});
		if (densities.length > 0) {
			scalars.push({
				knob: 'density',
				kind: 'scalar',
				type: 'enum',
				default: t.defaultDensity ?? null,
				allowed: densities,
			});
		}
	}

	// motion: intensity scalar (range derived from preset intensity values)
	if (module === 'motion' && t.presets) {
		const intensities = Object.values(t.presets)
			.map((p) => p?.intensity)
			.filter((n) => typeof n === 'number');
		const defPreset = resolveDefaultPreset('motion', t);
		scalars.push({
			knob: 'intensity',
			kind: 'scalar',
			type: 'number',
			default: typeof defPreset?.intensity === 'number' ? defPreset.intensity : null,
			...(intensities.length > 0
				? { min: Math.min(...intensities), max: Math.max(...intensities) }
				: {}),
		});
	}

	// iconography: scaleFactor scalar (range derived from preset scaleFactors)
	if (module === 'iconography' && t.presets) {
		const factors = Object.values(t.presets)
			.map((p) => p?.scaleFactor)
			.filter((n) => typeof n === 'number');
		const defPreset = resolveDefaultPreset('iconography', t);
		scalars.push({
			knob: 'scaleFactor',
			kind: 'scalar',
			type: 'number',
			default: typeof defPreset?.scaleFactor === 'number' ? defPreset.scaleFactor : null,
			...(factors.length > 0 ? { min: Math.min(...factors), max: Math.max(...factors) } : {}),
		});
	}

	// a11y: controlSize + focusMode enum scalars (allowed values derived from presets)
	if (module === 'a11y' && t.presets) {
		const presetVals = Object.values(t.presets);
		const sizes = [...new Set(presetVals.map((p) => p?.controlSize).filter(Boolean))];
		const modes = [...new Set(presetVals.map((p) => p?.focusMode).filter(Boolean))];
		const defPreset = resolveDefaultPreset('a11y', t);
		if (sizes.length > 0) {
			scalars.push({
				knob: 'controlSize',
				kind: 'scalar',
				type: 'enum',
				default: defPreset?.controlSize ?? null,
				allowed: sizes,
			});
		}
		if (modes.length > 0) {
			scalars.push({
				knob: 'focusMode',
				kind: 'scalar',
				type: 'enum',
				default: defPreset?.focusMode ?? null,
				allowed: modes,
			});
		}
	}

	// typography: base scalars (fontSize + lineHeight) + headingScale/fontFamily
	// enum knobs (names only — the ratio/stack values live in TypographyManager).
	if (module === 'typography') {
		const base = t.cssVariables?.base ?? {};
		if (base.fontSize != null) {
			scalars.push({ knob: 'fontSize', kind: 'scalar', type: 'string', default: String(base.fontSize) });
		}
		if (base.lineHeight != null) {
			scalars.push({ knob: 'lineHeight', kind: 'scalar', type: 'number', default: Number(base.lineHeight) });
		}
		const headingScales = Object.keys(t.headingScales ?? {});
		if (headingScales.length > 0) {
			scalars.push({
				knob: 'headingScale',
				kind: 'scalar',
				type: 'enum',
				default: t.defaultHeadingScale ?? null,
				allowed: headingScales,
			});
		}
		const fontFamilies = Object.keys(t.fontFamilies ?? {});
		if (fontFamilies.length > 0) {
			scalars.push({
				knob: 'fontFamily',
				kind: 'scalar',
				type: 'enum',
				default: t.defaultFontFamily ?? null,
				allowed: fontFamilies,
			});
		}
	}

	const themeable = presets.length > 0 || scalars.length > 0 || colorTokens.length > 0;

	return { module, themeable, presets, scalars, colorTokens, colorStates };
}

/**
 * Build the full manifest object from all discovered modules under `srcDir`.
 * Throws if a discovered module that is NOT in {@link PRESENTATIONAL} derives
 * zero settable knobs (a generator gap — a new themeable module was added but
 * `deriveModule` was never taught about it).
 * @param {string} srcDir absolute path to `packages/design-system/src`
 * @returns {import('../types').DesignSystemManifest}
 */
export function buildManifest(srcDir) {
	const moduleNames = discoverModules(srcDir);
	/** @type {Record<string, import('../types').TokenModule>} */
	const modules = {};
	for (const name of moduleNames) {
		const t = readTokensJson(getModuleDir(srcDir, name));
		if (t == null) {
			// discoverModules() guarantees tokens.json exists; a null here means it
			// vanished/was unreadable between discovery and read — fail loudly rather
			// than emit a manifest whose moduleNames and modules disagree.
			throw new Error(
				`[sync-manifest] ${name}: tokens.json missing or unreadable after discovery (inconsistent source tree)`
			);
		}
		const mod = deriveModule(name, t);
		if (!PRESENTATIONAL.has(name) && !mod.themeable) {
			throw new Error(
				`[sync-manifest] module "${name}" derived zero settable knobs but is not in ` +
					`PRESENTATIONAL. Teach deriveModule() about it, or add it to PRESENTATIONAL ` +
					`if it is intentionally presentational-only.`
			);
		}
		modules[name] = mod;
	}
	return { version: MANIFEST_VERSION, modules, moduleNames };
}
