/** @codex
{
  "id": "pithy.router",
  "title": "PithyJS Router Core",
  "category": "feature"
}
*/

// Export core types
export * from './router/core/types';

// Export matcher utilities
export * from './router/core/matcher';

// Export route tree utilities
export * from './router/core/route-tree';

// Export parameter utilities
export * from './router/core/params';

// Export utility functions
export * from './router/core/utils';

// Export router core
export * from './router/core/router';

// Export configuration utilities
export * from './router/core/config';

// Export the router link-directive attribute vocabulary (public); other
// constants in that module stay internal defaults.
export {
  ROUTER_LINK_ATTRS,
  ROUTER_LINK_MARKER_ATTRS,
} from './router/core/constants';

// Export history management
export * from './router/core/history';

// Export router directives
export {
  routerOutlet,
  routerLink,
  cleanupRouterDirectives,
  type RouterLinkOptions,
} from './router/integration/directives';

// Export directive binder for core integration
export {
  setGlobalRouter,
  getGlobalRouter,
  onGlobalRouter,
} from './router/integration/directive-binder';

// Export loader system
export * from './router/features/loaders';

// Export guards system
export * from './router/features/guards';

// Export prefetch system
export * from './router/features/prefetch';

// Export HMR system
export * from './router/integration/hmr';

// Export link interceptor
export * from './router/integration/link-interceptor';

// Export scroll and focus management
export * from './router/features/ux/scroll-focus';

// Export view transitions
export * from './router/features/ux/transitions';

// Export error handling system
export * from './router/features/errors';

// Export outlet system
export { OutletManager, type RouterInstance } from './router/features/outlet';
export { buildSegmentChain } from './router/features/outlet/segment-chain';

// Export history adapters
export {
  BrowserHistoryAdapter,
  MemoryHistoryAdapter,
} from './router/integration/history-adapter';
