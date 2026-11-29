export { html } from './html';
export { onDestroy } from './onDestroy';

// JIT compiler loading is NOT re-exported from this barrel to prevent
// parse5 from being pulled into production bundles via the barrel chain.
// Use the dedicated subpath export:
//   import { loadJITCompiler } from '@pithyjs/core/compile/parseHtml'

// NOTE: __applyBindings is NOT re-exported here — it's an internal API
// consumed by AOT-generated code via direct subpath import:
//   import { __applyBindings } from '@pithyjs/core/runtime/applyBindings'
// Fully implemented in Phase 5 (Runtime Binder) — see applyBindings.ts.

// Module cache (shared across router, prefetch, lazy components)
export {
  loadModule,
  getModuleRecord,
  invalidateModule,
  getResolvedModuleKeys,
  clearModuleCache,
  type ModuleRecord,
} from './module-cache';

// Lazy loading
export {
  lazy,
  isLazyHandle,
  preloadLazy,
  type LazyState,
  type LazyOptions,
  type LazyHandle,
} from './lazy';

// Async state primitives (reactive query + mutation)
export {
  createResource,
  createAction,
  type ResourceStatus,
  type ResourceFetcher,
  type ResourceOptions,
  type ResourceHandle,
  type ActionPerformer,
  type ActionOverlap,
  type ActionOptions,
  type ActionHandle,
  type ActionResult,
} from './resource';

// Visibility trigger (IntersectionObserver pool) - from @pithyjs/shared
export {
  DEFAULT_VISIBILITY_MARGIN,
  observeVisibilityOnce,
} from '@pithyjs/shared';

// App bootstrap (fresh mount, no hydration)
export { bootstrap, type BootstrapOptions } from './bootstrap';

// App configuration (re-export from @pithyjs/shared for convenience)
export { defineConfig, type PithyConfig } from '@pithyjs/shared';
