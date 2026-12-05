/** @codex
{
  "id": "pithy.ssr.client",
  "title": "SSR Client Hydration",
  "category": "runtime",
  "limitations": [
    {
      "id": "ssr-no-streaming",
      "severity": "low",
      "title": "SSR sends a page only once all of it has rendered; there is no streaming and no partial (island) hydration."
    }
  ]
}
*/

/**
 * @pithyjs/ssr/client - Client-side hydration exports
 *
 * Import from '@pithyjs/ssr/client' for client-side code.
 * This module is designed to be small for minimal bundle impact.
 */

// Types
export type { HydrateOptions, SerializedState } from '../shared/types.js';
export type { PithyConfig } from '@pithyjs/shared';
export type { BootstrapOptions } from './bootstrap.js';

// Config helper
export { defineConfig } from '@pithyjs/shared';

// Constants
export { STATE_VAR_NAME, HYDRATED_FLAG, SSR_VERSION } from '../shared/types.js';

// Bootstrap (imports from ./hydrate.js, not from this file — no circular dep)
export { bootstrap } from './bootstrap.js';

// Client API (hydration functions live in hydrate.ts)
export { hydrate, readState, isHydrating, isHydrated } from './hydrate.js';
