/** @codex
{
  "id": "pithy.ssr.server.render",
  "title": "SSR Render to String",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - Server-Side Rendering
 *
 * Core renderToString function that renders PithyJS components to HTML strings
 * on the server for SSR/SSG.
 */

import {
  collectUnhandledSSRRenderCrashes,
  resetSSRRenderCrashes,
  type Component,
} from '@pithyjs/core';
import { createRoot } from '@pithyjs/signals';
import {
  SSR_VERSION,
  type RenderResult,
  type RenderTiming,
  type SerializedState,
  type HeadState,
  type LayoutDiagnostics,
} from '../shared/types.js';
import {
  createSSRContext,
  getSSRContext,
  runWithSSRContextAsync,
  runWithComponentContext,
  runWithDestroyCallbacks,
  type CreateSSRContextOptions,
} from './context.js';
import { setupEnvironment } from './environment.js';
import { setContextGetter } from '../shared/head.js';
import { findSuspiciousGeometry, stripTaintedStyles } from './layout-taint.js';

/**
 * Collect layout-taint findings for a render, deduplicated.
 *
 * Returned to the caller rather than logged — see `RenderResult.layoutDiagnostics`.
 */
function buildLayoutDiagnostics(
  html: string,
  droppedStyles: string[]
): LayoutDiagnostics | undefined {
  const suspiciousGeometry = [...new Set(findSuspiciousGeometry(html))];
  const dropped = [...new Set(droppedStyles)];

  if (dropped.length === 0 && suspiciousGeometry.length === 0) return undefined;
  return { droppedStyles: dropped, suspiciousGeometry };
}

/**
 * Fail the render if a component crashed and no `@error-boundary` claimed it.
 *
 * The binders degrade at the crash site and record what they could not hand to
 * an `@error-boundary`. Whatever is still recorded once the render finishes is a
 * genuine failure, and throwing hands it to the per-route catch in `vite-ssg.ts`
 * so the route lands in `failed[]` and the CLI exits non-zero (BUG-018).
 *
 * @throws the first unhandled crash, wrapped so the tag is legible in the
 *   `Failed routes:` summary; the original error is kept as `cause`.
 */
function assertNoUnhandledComponentCrash(): void {
  const unhandled = collectUnhandledSSRRenderCrashes();
  if (unhandled.length === 0) return;

  const [first, ...rest] = unhandled;
  for (const crash of rest) {
    console.error(
      `[SSR] Component <${crash.tag}> also crashed during render:`,
      crash.error
    );
  }

  const suffix =
    rest.length > 0 ? ` (and ${rest.length} more component crash(es))` : '';
  const failure = new Error(
    `Component <${first.tag}> crashed during render: ${first.error.message}${suffix}`
  );
  // Assigned through a cast rather than passed to the constructor: the repo
  // targets ES2020, where neither `new Error(msg, { cause })` nor `.cause` is in
  // the lib's signature — though every runtime we ship to supports both. Worth
  // keeping: it is what preserves the component's own stack for the failure
  // report, which the message alone flattens away.
  (failure as Error & { cause?: unknown }).cause = first.error;
  throw failure;
}

// Wire up the head() function to access SSR context
// This bridges the shared head module to the server's AsyncLocalStorage-based context
setContextGetter(getSSRContext);

// Note: The global __getComponentContext getter is installed automatically when
// context.ts is loaded. This happens as a side effect of importing from './context.js'.

// =============================================================================
// Types
// =============================================================================

/**
 * Extended render options that include the App component
 */
export interface RenderToStringOptions {
  /** URL to render */
  url: string;
  /** The root component to render */
  App: Component;
  /** Additional context to pass to components */
  context?: Record<string, unknown>;
  /** App container ID (default: 'app') */
  appId?: string;
  /** Route parameters (from your router or explicitly provided; renderToString does not parse these from the URL) */
  params?: Record<string, string>;
  /** Query parameters (explicitly provided; if omitted or empty, they are parsed from the `url` search string by createSSRContext) */
  query?: Record<string, string>;
  /** Pre-populated loader data (from executeSSRLoaders) */
  loaderData?: Record<string, unknown>;
  /** Initial head state */
  head?: Partial<HeadState>;
  /** Initial HTTP status code (default: 200) */
  status?: number;
  // Note: timeout option was removed as it was not implemented.
  // If render timeout is needed in the future, it should be implemented
  // using AbortController pattern similar to loader timeout handling.
}

// =============================================================================
// Implementation
// =============================================================================

const HTML_INTEGRATION_POINTS = new Set([
  'foreignobject',
  'desc',
  'title',
  'mi',
  'mo',
  'mn',
  'ms',
  'mtext',
]);

function isHtmlIntegrationPoint(el: Element): boolean {
  const name = el.localName.toLowerCase();
  if (HTML_INTEGRATION_POINTS.has(name)) return true;
  return (
    name === 'annotation-xml' &&
    /^(text\/html|application\/xhtml\+xml)$/i.test(
      el.getAttribute('encoding') ?? ''
    )
  );
}

function inForeignContent(el: Element): boolean {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (isHtmlIntegrationPoint(p)) return false;
    const name = p.localName.toLowerCase();
    if (name === 'svg' || name === 'math') return true;
  }
  return false;
}

// An HTML parser reads these as raw text outside SVG and MathML, so it would
// show a text binding's comment anchors. It also drops a newline right after
// a <textarea> start tag.
function serializableRawText(root: Element | DocumentFragment): void {
  for (const el of root.querySelectorAll('textarea, title, style')) {
    if (inForeignContent(el)) continue;
    for (const node of [...el.childNodes])
      if (node.nodeType === 8) node.remove();
    el.normalize();
    if (el.localName !== 'textarea') continue;
    const first = el.firstChild as Text | null;
    if (first?.nodeType === 3 && /^[\r\n]/.test(first.data)) {
      first.data = '\n' + first.data;
    }
  }
  for (const template of root.querySelectorAll('template'))
    serializableRawText(template.content);
}

/** @codexApi {"parent":"pithy.ssr.server.render","name":"renderToString","stability":"experimental","signature":"(options: RenderToStringOptions) => Promise<RenderResult>"} */
/**
 * Render a PithyJS component to an HTML string
 *
 * Sets up the SSR environment, renders the component tree, collects head state,
 * and returns the result for hydration.
 *
 * @param options - Render options
 * @param options.url - The URL to render (required)
 * @param options.App - The root component to render (required)
 * @param options.context - Additional context passed to components
 * @param options.appId - Container element ID (default: 'app')
 * @param options.params - Pre-parsed route parameters (e.g., `{ id: '123' }`)
 * @param options.query - Pre-parsed query parameters (e.g., `{ tab: 'settings' }`)
 * @param options.loaderData - Pre-fetched loader data keyed by route segment ID
 * @param options.head - Initial head state (title, meta tags, etc.)
 * @param options.status - Initial HTTP status code (default: 200)
 * @returns Rendered HTML, head state, serialized state, and timing info
 *
 * @example Basic usage
 * ```ts
 * const result = await renderToString({
 *   url: '/dashboard',
 *   App,
 * });
 * ```
 *
 * @example With pre-parsed route data
 * ```ts
 * const result = await renderToString({
 *   url: '/users/123?tab=settings',
 *   App,
 *   params: { id: '123' },
 *   query: { tab: 'settings' },
 *   loaderData: { 'users.$id': userData },
 *   head: { title: 'User Profile' },
 *   status: 200,
 * });
 * ```
 */
export async function renderToString(
  options: RenderToStringOptions
): Promise<RenderResult> {
  const {
    url,
    App,
    context = {},
    appId = 'app',
    params,
    query,
    loaderData,
    head,
    status,
  } = options;
  const timing: RenderTiming = {
    total: 0,
    routeMatch: 0,
    loaders: 0,
    render: 0,
    serialize: 0,
  };

  const totalStart = performance.now();
  let env: ReturnType<typeof setupEnvironment> | undefined;

  try {
    // 1. Set up DOM environment (happy-dom)
    // Pass URL so window.location reflects the request path during SSR
    // Use URL constructor for proper URL normalization (handles relative paths, edge cases)
    const envUrl = new URL(url, 'http://localhost').toString();
    env = setupEnvironment({ url: envUrl, appId });

    // Only now, having taken ownership of the environment, is the crash
    // collector ours to clear. Routes render sequentially in one process, so a
    // leftover record would otherwise fail the *next* route.
    //
    // Deliberately AFTER `setupEnvironment`, which throws if an environment is
    // already active. Resetting first meant a nested or overlapping call wiped
    // the in-flight render's records on its way to that error, and the outer
    // render then passed its own crash assertion and reported success.
    resetSSRRenderCrashes();

    // 2. Create SSR context with any pre-populated data
    const ssrContextOptions: CreateSSRContextOptions = {
      url,
      params,
      query,
      loaderData,
      head,
      status,
    };
    const ssrContext = createSSRContext(ssrContextOptions);

    // 3. Run rendering within SSR context
    const result = await runWithSSRContextAsync(ssrContext, async () => {
      const renderStart = performance.now();

      // Use AsyncLocalStorage for component context and onDestroy isolation
      // This ensures concurrent renders don't interfere with each other
      // See Task 14 in docs/ssr/progress-tracker.md
      return runWithDestroyCallbacks(() =>
        runWithComponentContext(context, () => {
          let html = '';
          let destroy: (() => void) | undefined;
          let disposeSetup: (() => void) | undefined;
          let diagnostics: LayoutDiagnostics | undefined;

          try {
            // 4. Invoke the App component
            const componentResult = createRoot(disposeRoot => {
              disposeSetup = disposeRoot;
              return App();
            });
            destroy = componentResult.destroy;

            // 5. Get the app container and append the rendered content
            const appContainer = document.getElementById(appId);
            if (appContainer) {
              appContainer.appendChild(componentResult.el);
              html = appContainer.innerHTML;
            } else {
              // Fallback: serialize the node directly. Wrapping covers every
              // node kind uniformly — a component's `el` is a `Node`, so it may
              // be a fragment or a text node, neither of which has `outerHTML`.
              const wrapper = document.createElement('div');
              wrapper.appendChild(componentResult.el.cloneNode(true));
              serializableRawText(wrapper);
              html = wrapper.innerHTML;
            }

            // Drop any inline style derived from an unmeasurable layout. See
            // `layout-taint.ts`: measurements answer NaN on the server, so the
            // declarations they produce identify themselves.
            //
            // Cleaned on the DOM, before serialization — a regex over the
            // finished HTML cannot tell a style attribute from the same
            // characters inside app-authored content.
            const droppedStyles: string[] = [];
            if (appContainer) {
              stripTaintedStyles(appContainer, d => droppedStyles.push(d));
              serializableRawText(appContainer);
              html = appContainer.innerHTML;
            }

            diagnostics = buildLayoutDiagnostics(html, droppedStyles);

            // Checked once the tree is complete, so a crash a boundary went
            // on to handle is not reported — but before the `finally` below
            // tears the tree down, since the records reference its elements.
            assertNoUnhandledComponentCrash();

            timing.render = performance.now() - renderStart;

            // 6. Serialize state
            const serializeStart = performance.now();
            const state: SerializedState = {
              url: ssrContext.url,
              params: ssrContext.params,
              query: ssrContext.query,
              loaderData: ssrContext.loaderData,
              timestamp: Date.now(),
              version: SSR_VERSION,
            };
            timing.serialize = performance.now() - serializeStart;

            // 7. Collect head state
            const headState: HeadState = { ...ssrContext.head };

            return {
              html,
              head: headState,
              state,
              status: ssrContext.status,
              redirectTo: ssrContext.redirectTo,
              layoutDiagnostics: diagnostics,
            };
          } finally {
            // Call destroy if available
            try {
              if (typeof destroy === 'function') {
                try {
                  destroy();
                } catch {
                  // Ignore cleanup errors during SSR
                }
              }
            } finally {
              try {
                disposeSetup?.();
              } catch {
                // Ignore cleanup errors during SSR
              }
            }
          }
        })
      );
    });

    timing.total = performance.now() - totalStart;

    return {
      ...result,
      timing,
    };
  } finally {
    // Guarded for the same reason as the reset above: a call that never owned
    // the environment must not clear the records of the render that does.
    if (env) {
      // Never let a record outlive its render — a leaked entry would fail an
      // unrelated route later in the same process.
      resetSSRRenderCrashes();
      env.cleanup();
    }
  }
}
