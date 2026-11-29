declare module 'virtual:pithy-icons' {
  /** URL to the generated SVG sprite asset */
  export const SPRITE_URL: string;
  /** Array of all available icon names */
  export const ICON_NAMES: string[];
  /** Metadata per icon (viewBox, tags) */
  export const ICON_META: Record<string, { viewBox: string; tags: string[] }>;
}

declare module 'virtual:pithy-icons/sprite' {
  /** The generated sprite SVG text, for build-time symbol inlining. */
  export const SPRITE_CONTENT: string;
}
