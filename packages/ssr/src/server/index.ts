/** @codex
{
  "id": "pithy.ssr.server",
  "title": "SSR Server Runtime",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr/server - Server-side rendering exports
 *
 * Import from '@pithyjs/ssr/server' for server-side code.
 */

// Types
export type {
  RenderResult,
  SSRContext,
  SSREnvironment,
  ShellOptions,
  HeadState,
  HeadConfig,
  SerializedState,
  SSGResult,
} from '../shared/types.js';

// Constants
export { SSR_VERSION } from '../shared/types.js';

// Context API
export {
  createSSRContext,
  getSSRContext,
  runWithSSRContext,
  runWithSSRContextAsync,
  isSSR,
  type CreateSSRContextOptions,
} from './context.js';

// Initialize head API context getter (side effect)
// This wires up the head() function to access SSR context
import { setContextGetter } from '../shared/head.js';
import { getSSRContext } from './context.js';
setContextGetter(getSSRContext);

// Environment API
export {
  setupEnvironment,
  withEnvironment,
  withEnvironmentAsync,
  type SetupEnvironmentOptions,
} from './environment.js';

// Router Adapter API
export {
  SSRHistoryAdapter,
  type SSRHistoryAdapterOptions,
  type SSRRedirect,
} from './router-adapter.js';

// Loader API
export {
  executeSSRLoaders,
  extractLoadersFromRouteTree,
  createSSRLoaderContext,
  serializeLoaderData,
  deserializeLoaderData,
  generateCacheControlHeader,
  type SSRRouteSegment,
  type ExecuteLoadersOptions,
  type ExecuteLoadersResult,
  type SSRCacheHints,
  type SerializedLoaderData,
} from './loaders.js';

// HTML Shell API (Task 8)
export { htmlShell } from './html-shell.js';

// Render API (Task 7 - Implemented)
export { renderToString, type RenderToStringOptions } from './render.js';

// Route Render API (Task 12 - Full SSR pipeline)
export {
  renderRoute,
  type RenderRouteOptions,
  type RenderRouteResult,
} from './render-route.js';

// Worker Pool API
export {
  createSSRWorkerPool,
  SSRWorkerPool,
  type SSRWorkerPoolOptions,
  type WorkerRenderOptions,
} from './worker-pool.js';

// PithyApp API (Task 15 - Request → Response boundary)
export {
  PithyApp,
  createApp,
  type PithyAppOptions,
  type PithyMiddleware,
} from './app.js';

// Shell helpers (shared between SSR dev plugin and SSG build)
export {
  mergeHead,
  findOutletMatch,
  injectIntoOutlet,
  wrapInLayouts,
  type LayoutsResult,
  type RenderedView,
} from '../shared/shell-helpers.js';

// SSG Build API (Task 10)
export {
  generateStaticSite,
  type GenerateStaticSiteOptions,
} from '../build/ssg.js';
