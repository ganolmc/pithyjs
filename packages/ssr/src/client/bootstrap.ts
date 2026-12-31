/** @codex
{
  "id": "pithy.ssr.client-bootstrap",
  "title": "SSR Client Bootstrap (Hydration-Aware)",
  "category": "feature"
}
*/

/**
 * @pithyjs/ssr/client - Client Bootstrap (hydration-aware)
 *
 * Wraps @pithyjs/core's fresh-mount bootstrap with hydration detection.
 * Auto-detects whether to hydrate SSG content or do a fresh mount
 * based on the presence of SSR state on the window.
 *
 * For non-SSR apps, use `bootstrap` from `@pithyjs/core` directly.
 *
 * @example
 * ```ts
 * // main.ts (the only entry file apps need)
 * import { bootstrap } from '@pithyjs/ssr/client';
 * import config from '../pithy.config';
 * import { routes } from 'virtual:pithy/routes.gen';
 * import App from './App';
 *
 * await bootstrap({ App, routes, config });
 * ```
 */

import {
  bootstrap as coreBootstrap,
  type BootstrapOptions as CoreBootstrapOptions,
} from '@pithyjs/core';
import { createRouter } from '@pithyjs/router';
import { initDesignSystem } from '@pithyjs/design-system';
import { hydrate, readState, hasStarted } from './hydrate.js';

/**
 * SSR bootstrap options — core's options minus `createRouter`, which this
 * wrapper injects from `@pithyjs/router` itself. SSR consumers must NOT pass it,
 * so the exported type omits it (re-exporting core's type directly would be
 * misleading now that core requires `createRouter`).
 */
/** @codexApi {"parent":"pithy.ssr.client-bootstrap","name":"BootstrapOptions","stability":"stable","signature":"Omit<CoreBootstrapOptions, 'createRouter'>"} */
export type BootstrapOptions = Omit<CoreBootstrapOptions, 'createRouter'>;

// =============================================================================
// Implementation
// =============================================================================

/** The router of the last app started here: a restart replaces it. */
let started: ReturnType<typeof createRouter> | undefined;

/** An app whose page never went live still has its router's listeners. */
function disposeStarted(): void {
  started?.dispose();
  started = undefined;
}

/**
 * Bootstrap a PithyJS application with automatic hydration detection.
 *
 * If SSR state is found on the page, hydrates the static HTML.
 * Otherwise, delegates to `@pithyjs/core`'s fresh-mount bootstrap.
 *
 * SSR consumers do not pass `createRouter` — this wrapper injects the
 * router factory from `@pithyjs/router` (which @pithyjs/ssr already depends on)
 * when delegating to core's fresh-mount bootstrap.
 *
 * @param options - Bootstrap options (App, routes, config)
 */
/** @codexApi {"parent":"pithy.ssr.client-bootstrap","name":"bootstrap","stability":"stable","signature":"(options: BootstrapOptions) => Promise<void>"} */
export async function bootstrap(options: BootstrapOptions): Promise<void> {
  const { App, routes, config } = options;

  // Dev loads the JIT compiler (parse5) before any component renders: an app's
  // own templates are AOT in dev, but `aot: false`, JIT fallbacks and
  // third-party packages that ship uncompiled templates are not. Production
  // builds drop this block (import.meta.env.DEV → false).
  if (import.meta.env?.DEV) {
    // @ts-ignore TS2307 — resolved by Vite, not tsc (direct subpath avoids barrel re-export)
    const { loadJITCompiler } = await import('@pithyjs/core/compile/parseHtml');
    await loadJITCompiler();
  }

  // Auto-detect: hydrate if SSR state exists, otherwise fresh mount
  const state = readState();

  if (state) {
    // ── Hydration path (SSR-specific) ────────────────────────────────────
    // Guard: if hydrate() already ran (e.g. duplicated script tag), bail
    // out before creating a second Router with its own history listeners.
    if (hasStarted()) {
      if (import.meta.env?.DEV) {
        console.warn(
          '[pithy] bootstrap() called but app is already hydrated — skipping.'
        );
      }
      return;
    }

    // Validate container before any side effects (router installs
    // history listeners and link interceptors on construction).
    const appId = config.appId ?? 'app';
    const target = document.getElementById(appId);
    if (!target) {
      throw new Error(`[pithy] Container element #${appId} not found`);
    }

    // Init design system before hydration (CSS tokens needed for rendering).
    // Router is created only after hydration/fallback succeeds to avoid
    // leaking global history listeners if hydration fails completely.
    if (config.designSystem) {
      initDesignSystem(
        config.designSystem as Parameters<typeof initDesignSystem>[0]
      );
    }

    // Apply entrance animation preset (before hydration — sections
    // read data-entrance during observeEntrance() at component init)
    if (config.entrance?.preset) {
      const validPresets = ['none', 'subtle', 'standard', 'expressive'];
      const preset = validPresets.includes(config.entrance.preset)
        ? config.entrance.preset
        : 'standard';
      document.documentElement.setAttribute('data-entrance', preset);
    }

    disposeStarted();

    hydrate(App, {
      target,
      state,
      // As `Router.mount` reads it, where '' means the default too.
      outletSelector:
        (config.router?.outletSelector as string | undefined) ||
        '[data-router-outlet]',
      onHydrated: () => {
        // Fires on both successful hydration AND successful fallback remount.
        // Create router here — constructor installs global listeners, so we
        // only do this after the DOM is in a known-good state.
        const router = createRouter(
          routes,
          (config.router ?? {}) as Parameters<typeof createRouter>[1]
        );
        started = router;
        router.mount(target);
        return router.ready();
      },
      onError: err => {
        // Log only — hydrate() owns the fallback remount and calls
        // onHydrated after successful recovery, where we mount the router.
        if (import.meta.env?.DEV) {
          console.error(
            '[pithy] Hydration failed, falling back to fresh render:',
            err
          );
        }
      },
    });
    // Not awaited: entries `await bootstrap()` at the top level, and a page's
    // chunk may import the entry, so each would wait for the other for ever.
    if (import.meta.env?.DEV) {
      void started?.ready().then(live => {
        if (live) console.log('[pithy] Hydrated and interactive');
      });
    }
  } else {
    // ── Fresh mount — delegate to core ─────────────────────────────────
    // Inject the router factory so SSR callers don't have to pass it.
    await coreBootstrap({ ...options, createRouter });
  }
}
