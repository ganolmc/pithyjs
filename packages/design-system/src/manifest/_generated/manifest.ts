/** @codex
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
 * per-module `tokens.json` source of truth.
 *
 * @see {@link DesignSystemManifest}
 */
export const DESIGN_SYSTEM_MANIFEST: DesignSystemManifest = {
	"version": 1,
	"modules": {
		"a11y": {
			"module": "a11y",
			"themeable": true,
			"presets": [
				{
					"knob": "preset",
					"kind": "preset",
					"presets": [
						"default",
						"strict",
						"compact"
					],
					"default": "default"
				}
			],
			"scalars": [
				{
					"knob": "controlSize",
					"kind": "scalar",
					"type": "enum",
					"default": "md",
					"allowed": [
						"md",
						"lg",
						"sm"
					]
				},
				{
					"knob": "focusMode",
					"kind": "scalar",
					"type": "enum",
					"default": "auto",
					"allowed": [
						"auto",
						"always"
					]
				}
			],
			"colorTokens": [],
			"colorStates": []
		},
		"borders": {
			"module": "borders",
			"themeable": true,
			"presets": [
				{
					"knob": "preset",
					"kind": "preset",
					"presets": [
						"minimal",
						"subtle",
						"standard",
						"strong"
					],
					"default": null
				}
			],
			"scalars": [],
			"colorTokens": [],
			"colorStates": []
		},
		"colors": {
			"module": "colors",
			"themeable": true,
			"presets": [],
			"scalars": [],
			"colorTokens": [
				{
					"name": "bg",
					"category": "surfaces",
					"hasStateVariants": false
				},
				{
					"name": "surface",
					"category": "surfaces",
					"hasStateVariants": true
				},
				{
					"name": "surface-variant",
					"category": "surfaces",
					"hasStateVariants": true
				},
				{
					"name": "surface-dim",
					"category": "surfaces",
					"hasStateVariants": false
				},
				{
					"name": "surface-bright",
					"category": "surfaces",
					"hasStateVariants": false
				},
				{
					"name": "overlay",
					"category": "surfaces",
					"hasStateVariants": false
				},
				{
					"name": "text",
					"category": "text",
					"hasStateVariants": false
				},
				{
					"name": "text-muted",
					"category": "text",
					"hasStateVariants": false
				},
				{
					"name": "text-inverse",
					"category": "text",
					"hasStateVariants": false
				},
				{
					"name": "primary",
					"category": "brand",
					"hasStateVariants": true
				},
				{
					"name": "secondary",
					"category": "brand",
					"hasStateVariants": true
				},
				{
					"name": "tertiary",
					"category": "brand",
					"hasStateVariants": true
				},
				{
					"name": "on-primary",
					"category": "onBrand",
					"hasStateVariants": false
				},
				{
					"name": "on-secondary",
					"category": "onBrand",
					"hasStateVariants": false
				},
				{
					"name": "on-tertiary",
					"category": "onBrand",
					"hasStateVariants": false
				},
				{
					"name": "on-surface",
					"category": "onBrand",
					"hasStateVariants": false
				},
				{
					"name": "on-surface-variant",
					"category": "onBrand",
					"hasStateVariants": false
				},
				{
					"name": "success",
					"category": "status",
					"hasStateVariants": true
				},
				{
					"name": "info",
					"category": "status",
					"hasStateVariants": true
				},
				{
					"name": "warning",
					"category": "status",
					"hasStateVariants": true
				},
				{
					"name": "danger",
					"category": "status",
					"hasStateVariants": true
				},
				{
					"name": "on-success",
					"category": "onStatus",
					"hasStateVariants": false
				},
				{
					"name": "on-info",
					"category": "onStatus",
					"hasStateVariants": false
				},
				{
					"name": "on-warning",
					"category": "onStatus",
					"hasStateVariants": false
				},
				{
					"name": "on-danger",
					"category": "onStatus",
					"hasStateVariants": false
				},
				{
					"name": "border",
					"category": "borders",
					"hasStateVariants": false
				},
				{
					"name": "divider",
					"category": "borders",
					"hasStateVariants": false
				},
				{
					"name": "focus-ring",
					"category": "borders",
					"hasStateVariants": false
				},
				{
					"name": "on-focus-ring",
					"category": "borders",
					"hasStateVariants": false
				},
				{
					"name": "categorical-1",
					"category": "categorical",
					"hasStateVariants": false
				},
				{
					"name": "categorical-2",
					"category": "categorical",
					"hasStateVariants": false
				},
				{
					"name": "categorical-3",
					"category": "categorical",
					"hasStateVariants": false
				},
				{
					"name": "categorical-4",
					"category": "categorical",
					"hasStateVariants": false
				},
				{
					"name": "categorical-5",
					"category": "categorical",
					"hasStateVariants": false
				},
				{
					"name": "categorical-6",
					"category": "categorical",
					"hasStateVariants": false
				}
			],
			"colorStates": [
				"hover",
				"active",
				"selected",
				"disabled"
			]
		},
		"iconography": {
			"module": "iconography",
			"themeable": true,
			"presets": [
				{
					"knob": "preset",
					"kind": "preset",
					"presets": [
						"compact",
						"comfortable",
						"spacious"
					],
					"default": "comfortable"
				}
			],
			"scalars": [
				{
					"knob": "scaleFactor",
					"kind": "scalar",
					"type": "number",
					"default": 1,
					"min": 0.875,
					"max": 1.125
				}
			],
			"colorTokens": [],
			"colorStates": []
		},
		"layout": {
			"module": "layout",
			"themeable": false,
			"presets": [],
			"scalars": [],
			"colorTokens": [],
			"colorStates": []
		},
		"motion": {
			"module": "motion",
			"themeable": true,
			"presets": [
				{
					"knob": "preset",
					"kind": "preset",
					"presets": [
						"calm",
						"smooth",
						"snappy",
						"minimal",
						"instant"
					],
					"default": "smooth"
				}
			],
			"scalars": [
				{
					"knob": "intensity",
					"kind": "scalar",
					"type": "number",
					"default": 1,
					"min": 0,
					"max": 1.2
				}
			],
			"colorTokens": [],
			"colorStates": []
		},
		"radius": {
			"module": "radius",
			"themeable": true,
			"presets": [
				{
					"knob": "preset",
					"kind": "preset",
					"presets": [
						"sharp",
						"subtle",
						"rounded",
						"bubble"
					],
					"default": "rounded"
				}
			],
			"scalars": [],
			"colorTokens": [],
			"colorStates": []
		},
		"shadows": {
			"module": "shadows",
			"themeable": true,
			"presets": [
				{
					"knob": "preset",
					"kind": "preset",
					"presets": [
						"flat",
						"soft",
						"elevated",
						"dramatic"
					],
					"default": "elevated"
				}
			],
			"scalars": [],
			"colorTokens": [],
			"colorStates": []
		},
		"spacing": {
			"module": "spacing",
			"themeable": true,
			"presets": [
				{
					"knob": "preset",
					"kind": "preset",
					"presets": [
						"geometric",
						"golden",
						"moderate"
					],
					"default": "geometric"
				}
			],
			"scalars": [
				{
					"knob": "density",
					"kind": "scalar",
					"type": "enum",
					"default": "comfortable",
					"allowed": [
						"compact",
						"comfortable",
						"spacious"
					]
				}
			],
			"colorTokens": [],
			"colorStates": []
		},
		"typography": {
			"module": "typography",
			"themeable": true,
			"presets": [],
			"scalars": [
				{
					"knob": "fontSize",
					"kind": "scalar",
					"type": "string",
					"default": "16px"
				},
				{
					"knob": "lineHeight",
					"kind": "scalar",
					"type": "number",
					"default": 1.5
				},
				{
					"knob": "headingScale",
					"kind": "scalar",
					"type": "enum",
					"default": "M",
					"allowed": [
						"S",
						"M",
						"L",
						"XL"
					]
				},
				{
					"knob": "fontFamily",
					"kind": "scalar",
					"type": "enum",
					"default": "system",
					"allowed": [
						"system",
						"inter",
						"geometric",
						"serif"
					]
				}
			],
			"colorTokens": [],
			"colorStates": []
		}
	},
	"moduleNames": [
		"a11y",
		"borders",
		"colors",
		"iconography",
		"layout",
		"motion",
		"radius",
		"shadows",
		"spacing",
		"typography"
	]
};
