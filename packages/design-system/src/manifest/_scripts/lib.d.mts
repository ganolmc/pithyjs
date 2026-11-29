/**
 * Type declarations for the JS build lib (`lib.mjs`), so TypeScript consumers
 * (e.g. `tests/manifest.test.ts`) can import the shared discovery + build
 * helpers with types. The runtime implementation lives in `lib.mjs`.
 */
import type {
	DesignSystemManifest,
	TokenModule,
	KnobPreset,
} from '../types';

export declare const MANIFEST_VERSION: number;
export declare const PRESENTATIONAL: ReadonlySet<string>;

export declare function discoverModules(srcDir: string): string[];
export declare function resolveDefaultPreset(
	module: string,
	t: Record<string, unknown>,
): Record<string, unknown> | null;
export declare function presetKnob(
	knob: string,
	presetsObj: unknown,
	def: string | null,
): KnobPreset | null;
export declare function deriveModule(
	module: string,
	t: Record<string, unknown>,
): TokenModule;
export declare function buildManifest(srcDir: string): DesignSystemManifest;
