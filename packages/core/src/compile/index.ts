export { compileTemplate } from './compileTemplate';
export { compileNodes } from './compileNodes';
export {
  renderChildren,
  captureChildren,
  readChildPayload,
  type ChildPayload,
} from './renderChildren';
// parseHtml is NOT re-exported from this barrel to prevent parse5 from
// being pulled into production bundles. Use the dedicated subpath export:
//   import { loadJITCompiler } from '@pithyjs/core/compile/parseHtml'
export { injectScopedStyle } from './injectScopedStyle';

// Only export these if useful for advanced users / SSR:
export { bindTextInterpolations } from './binds/bindTextInterpolations';
export { bindEventHandlers } from './binds/bindEventHandlers';
export { bindClassDirectives } from './binds/bindClassDirectives';
export { bindComponentTags } from './binds/bindComponentsTags';
export {
  bindForLoops,
  createLoopManager,
  type ChildFactory,
  type LoopManager,
} from './forLoops';
export { bindTemplateDirectives } from './compileTemplate';

// Content projection types (stable — part of the component authoring API)
export type { SlotMap } from './contentProjection';
export { declareSlots } from './contentProjection';

// The explicit static-render signal. `@pithyjs/ssr`'s setupEnvironment() copies
// a happy-dom window onto globalThis — IntersectionObserver, requestAnimationFrame
// and matchMedia included — so no `typeof` feature check can distinguish a server
// render from a browser. Packages that must branch on it (e.g. @pithyjs/ui-kit's
// section entrance animations, BUG-010) read this rather than hand-rolling their
// own derivation of the underlying `__PITHY_SSR__` global.
export { isSSRMode } from './ssrMode';

// Custom directive registry - allows external packages (router, etc.) to register binders
export {
  registerDirectiveBinder,
  unregisterDirectiveBinder,
  executeCustomDirectiveBinders,
  type DirectiveBinder,
} from './binds/directiveRegistry';

// Error boundary functions for router integration:
export {
  boundaryForElement,
  setBoundaryError,
  clearBoundaryError,
  registerBoundary,
} from './binds/bindErrorBoundary';
export type { BoundaryInfo } from './binds/bindErrorBoundary';

// Unhandled component crashes recorded during a server render. Consumed by
// @pithyjs/ssr's renderToString so a crash fails its route (BUG-018).
//
// Only the two read/lifecycle APIs are public. `recordSSRRenderCrash` and
// `clearSSRRenderCrash` mutate the registry and are called exclusively by the
// binders inside this package, so they are annotated `internal` rather than
// exported here — advertising them as stable in the generated API table while
// leaving them unimportable is worse than either alternative.
export {
  collectUnhandledSSRRenderCrashes,
  resetSSRRenderCrashes,
} from './ssrCrashes';
export type { SSRRenderCrash } from './ssrCrashes';
