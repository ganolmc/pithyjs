// Every specifier below carries an explicit `.js` extension (and names
// `index.js` for directory barrels) so `dist/index.js` is loadable by bare Node
// ESM, which does not do extension resolution. `vite.config.ts` files are
// bundled by esbuild and then run by Node with bare specifiers left external,
// so an extensionless emit here fails those configs with ERR_MODULE_NOT_FOUND
// the moment anything they bundle imports `@pithyjs/shared`. Every other module
// in this package already follows the convention.

// Runtime utilities
export {
  DEFAULT_VISIBILITY_MARGIN,
  observeVisibilityOnce,
} from './runtime/visibility-trigger.js';

// HTML utilities (XSS prevention)
export { escapeHtml } from './html/index.js';

// Validation utilities
export { isValidJsIdentifier } from './validation/identifiers.js';
export { isSafeHref } from './validation/url.js';
export { isEmailAddress } from './validation/email.js';

// App configuration
export { defineConfig, type PithyConfig } from './config.js';

// Route types (shared between core and router to avoid circular deps)
export type {
  RouteNode,
  MountableRouter,
  RouterFactory,
} from './types/route.js';

// Theme-mode types (shared between design-system, site-config, and the editor
// so the `'light' | 'dark'` literal isn't re-declared in each package)
export type { ThemeMode, ThemeModePreference } from './types/theme.js';

// Export entry names
export { escapeEntrySegment } from './routes/entry-segment.js';

// Slot utilities
export { orderSlotNames } from './slots.js';
