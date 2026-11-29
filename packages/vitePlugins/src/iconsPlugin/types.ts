/** @codex
{
  "id": "pithy.vite-plugin-icons-types",
  "title": "Icon Sprite Plugin Types",
  "category": "types",
  "description": "TypeScript interfaces for icon sprite plugin options and resolved configuration.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "iconsPlugin.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

/** Plugin configuration options */
/** @codexApi {"parent":"pithy.vite-plugin-icons","name":"PithyIconsOptions","stability":"stable","signature":"interface PithyIconsOptions"} */
export interface PithyIconsOptions {
  /** Directory containing SVG icon files. Default: "src/icons" */
  dir?: string;
  /** Prefix for symbol IDs in the sprite. Default: "" (use filename as-is) */
  prefix?: string;
  /** Whether to strip hardcoded fill/stroke and replace with currentColor. Default: true */
  enforceCurrentColor?: boolean;
  /** Whether to emit debug logging. Default: false */
  debug?: boolean;
}

/** Resolved plugin configuration with all defaults applied */
export interface ResolvedIconsOptions {
  dir: string;
  prefix: string;
  enforceCurrentColor: boolean;
  debug: boolean;
}

/** Metadata for a single icon in the sprite */
export interface SpriteIconMeta {
  /** Original viewBox from the SVG */
  viewBox: string;
  /** Optional search tags (from filename segments) */
  tags: string[];
}

/** Virtual module ID for the generated icon sprite module */
export const VIRTUAL_MODULE_ID = 'virtual:pithy-icons';

/** Resolved virtual module ID (Vite convention: \0 prefix) */
export const RESOLVED_VIRTUAL_MODULE_ID = '\0' + VIRTUAL_MODULE_ID;

/**
 * Virtual module exposing the sprite's *text*, not its URL.
 *
 * Static export has to fold the used `<symbol>`s into the page, and the sprite
 * only ever existed as a served file or a Rollup asset. Kept as a separate
 * module rather than another export of {@link VIRTUAL_MODULE_ID} so the sheet
 * never rides along in a client bundle that merely wants `SPRITE_URL`.
 */
export const SPRITE_CONTENT_MODULE_ID = 'virtual:pithy-icons/sprite';

/** Resolved id for {@link SPRITE_CONTENT_MODULE_ID} (Vite convention: \0 prefix) */
export const RESOLVED_SPRITE_CONTENT_MODULE_ID =
  '\0' + SPRITE_CONTENT_MODULE_ID;

/** Default options */
/** @codexApi {"parent":"pithy.vite-plugin-icons","name":"resolveOptions","stability":"stable","signature":"(options: PithyIconsOptions) => ResolvedIconsOptions"} */
export function resolveOptions(
  options: PithyIconsOptions
): ResolvedIconsOptions {
  return {
    dir: options.dir ?? 'src/icons',
    prefix: options.prefix ?? '',
    enforceCurrentColor: options.enforceCurrentColor ?? true,
    debug: options.debug ?? false,
  };
}
