/** @codex
{
  "id": "pithy.runtime.bootstrap",
  "title": "App Bootstrap (Fresh Mount)",
  "category": "runtime"
}
*/

/**
 * @pithyjs/core - Fresh-mount Bootstrap
 *
 * Handles the standard app startup sequence for non-SSR apps:
 * 1. Initialize design system (if configured)
 * 2. Render App component and mount to DOM
 * 3. Create router (after App succeeds to avoid leaking listeners)
 * 4. Mount router (finds outlet, enables navigation)
 *
 * For SSR hydration, use `bootstrap` from `@pithyjs/ssr/client` instead —
 * it wraps this function and adds hydration detection.
 */

import type { Component } from '../types';
import type { PithyConfig, RouteNode, RouterFactory } from '@pithyjs/shared';
import { initDesignSystem } from '@pithyjs/design-system';

// =============================================================================
// Types
// =============================================================================

export interface BootstrapOptions {
  /** The root App component */
  App: Component;
  /** Route tree (from virtual:pithy/routes.gen) */
  routes: RouteNode[];
  /** App configuration (from pithy.config.ts) */
  config: PithyConfig;
  /**
   * Router factory — pass `createRouter` from `@pithyjs/router`.
   *
   * Injected rather than imported so core never depends on the router
   * package, breaking the core ↔ router circular dependency.
   */
  createRouter: RouterFactory;
}

// =============================================================================
// Implementation
// =============================================================================

/**
 * Bootstrap a PithyJS app with fresh mount (no hydration).
 *
 * In dev mode, automatically loads the JIT compiler (parse5) for runtime
 * `html\`\`` templates. In production, JIT is not loaded — templates must
 * be AOT-compiled. If your production app uses runtime `html()` templates,
 * call `loadJITCompiler()` from `@pithyjs/core/compile/parseHtml` before
 * calling `bootstrap()`.
 *
 * @example
 * ```ts
 * import { bootstrap } from '@pithyjs/core';
 * import { createRouter } from '@pithyjs/router';
 * import config from '../pithy.config';
 * import { routes } from 'virtual:pithy/routes.gen';
 * import App from './App';
 *
 * await bootstrap({ App, routes, config, createRouter });
 * ```
 */
/** @codexApi {"parent":"pithy.runtime.bootstrap","name":"bootstrap","stability":"stable","signature":"(options: BootstrapOptions) => Promise<void>"} */
export async function bootstrap(options: BootstrapOptions): Promise<void> {
  const { App, routes, config } = options;

  // 0. Validate preconditions before any side effects (fail fast — don't leave
  //    a partially-mounted app if an untyped/JS caller omits a required option).
  //    `createRouter` is required by TS, but a JS caller could omit it; surface
  //    a clear, actionable error here rather than "createRouter is not a function"
  //    after App has already mounted.
  if (typeof options.createRouter !== 'function') {
    throw new Error(
      "[pithy] bootstrap() requires a 'createRouter' option — pass `createRouter` from '@pithyjs/router'."
    );
  }

  const appId = config.appId ?? 'app';
  const target = document.getElementById(appId);
  if (!target) {
    throw new Error(`[pithy] Container element #${appId} not found`);
  }

  // 1. Dev loads the JIT compiler (parse5) before any component renders: an
  //    app's own templates are AOT in dev, but templates the transform never
  //    reads (installed packages' built JS), `aot: false` and JIT fallbacks are
  //    not. Production builds drop this block (import.meta.env.DEV → false).
  if (import.meta.env?.DEV) {
    const { loadJITCompiler } = await import('../compile/parseHtml');
    await loadJITCompiler();
  }

  // 2. Initialize design system
  if (config.designSystem) {
    initDesignSystem(
      config.designSystem as Parameters<typeof initDesignSystem>[0]
    );
  }

  // 3. Apply entrance animation preset (before App mount — sections
  //    read data-entrance during observeEntrance() at component init)
  if (config.entrance?.preset) {
    const validPresets = ['none', 'subtle', 'standard', 'expressive'];
    const preset = validPresets.includes(config.entrance.preset)
      ? config.entrance.preset
      : 'standard';
    document.documentElement.setAttribute('data-entrance', preset);
  }

  // 4. Mount App component (before router so if App() throws,
  //    no router listeners are leaked)
  const app = App();
  target.appendChild(app.el);

  // 5. Create router (after App succeeds — constructor installs
  //    global history listeners and link interceptors).
  //    The factory is injected via options (pass `createRouter` from
  //    @pithyjs/router) so core never imports the router package — breaking
  //    the core ↔ router circular dependency. (Presence validated at step 0.)
  const router = options.createRouter(
    routes,
    (config.router ?? {}) as Record<string, unknown>
  );

  // 6. Mount router (finds outlet, sets global, handles HMR)
  router.mount(target);
}
