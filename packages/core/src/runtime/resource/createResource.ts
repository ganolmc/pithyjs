/** @codex
{
  "id": "pithy.core.resource",
  "title": "Async State Primitive",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * `createResource` — reactive async read (a query).
 *
 * Wraps an async fetch in three signals (`data`, `error`, `status`) so a
 * template can bind to loading and error states directly instead of the app
 * hand-rolling `isLoading` booleans around every `await`.
 *
 * @module runtime/resource/createResource
 */

import { onCleanup } from '@pithyjs/signals';
import { isSSRMode } from '../../compile/ssrMode';
import { createAsyncEngine, DROPPED } from './engine';
import type {
  ActionResult,
  ResourceFetcher,
  ResourceHandle,
  ResourceOptions,
} from './types';

/**
 * Create a reactive async resource.
 *
 * The fetcher runs immediately by default and again on every `refetch()`. The
 * newest run always wins: a superseded response can never write state, even if
 * its fetcher ignored the abort signal (see `engine.ts`).
 *
 * ## Server rendering
 *
 * Under ANY server render the fetcher is NOT called and the resource resolves to
 * `'idle'` — deliberately not `'loading'`, so a prerendered page ships its
 * empty/idle markup rather than a spinner frozen into the HTML. `refetch()` is
 * inert there too.
 *
 * SCOPE: this covers static generation *and* per-request dynamic SSR. The gate
 * is `isSSRMode()`, and `@pithyjs/ssr` sets `__PITHY_SSR__` in `setupEnvironment()`,
 * which every `renderToString()` call runs — not only the SSG build. Suppression
 * is correct for both: the renderer awaits *route loaders*, which it discovers
 * declaratively from the route tree, and has no way to discover a resource
 * constructed inside a component body mid-render. Server-side data belongs in a
 * loader; a resource that fired here could never contribute to the HTML anyway.
 *
 * The flag is read at call time on purpose: it toggles per render while modules
 * stay cached across renders in one process, so capturing it in a module const
 * would poison every later render.
 *
 * @typeParam T - Type of the resolved data.
 * @typeParam E - Type of the carried error (`unknown` by default — thrown values
 *   are carried by reference and never wrapped).
 * @param fetcher - Function producing the data. Receives an `AbortSignal` that is
 *   aborted on refetch, reset and destroy.
 * @param options - Behaviour options, see {@link ResourceOptions}.
 * @returns A {@link ResourceHandle} whose `destroy()` MUST be called from the
 *   owning component's cleanup.
 *
 * @example
 * ```ts
 * const user = createResource(signal => fetch('/api/me', { signal }).then(r => r.json()));
 *
 * // in a template: {{ user.loading() ? 'Loading…' : user.data()?.name }}
 *
 * onDestroy(() => user.destroy());
 * ```
 */
/** @codexApi {"parent":"pithy.core.resource","name":"createResource","stability":"stable","signature":"<T, E = unknown>(fetcher: ResourceFetcher<T>, options?: ResourceOptions) => ResourceHandle<T, E>"} */
export function createResource<T, E = unknown>(
  fetcher: ResourceFetcher<T>,
  options: ResourceOptions = {}
): ResourceHandle<T, E> {
  const { immediate = true, keepPreviousData = false } = options;

  const engine = createAsyncEngine<T, E>({ keepPreviousData });

  function refetch(): Promise<ActionResult<T, E>> {
    // Read isSSRMode() at CALL time — never hoist it into a module const.
    if (isSSRMode()) return Promise.resolve(DROPPED);
    return engine.execute(signal => fetcher(signal));
  }

  const handle: ResourceHandle<T, E> = {
    data: engine.data,
    error: engine.error,
    status: engine.status,
    // Plain accessor rather than computed(): it still tracks reactively because
    // it reads status() inside the caller's effect.
    loading: () => engine.status() === 'loading',
    refetch,
    reset: engine.reset,
    destroy: engine.destroy,
  };

  if (immediate) {
    void refetch();
  }

  // Best effort only: onCleanup() outside an effect is a SILENT no-op, so this
  // helps when the resource happens to be created inside one and does nothing
  // otherwise. The explicit destroy() remains the contract.
  //
  // "Best effort" means only that `onCleanup()` outside an effect is a silent
  // no-op. Under an owner this now fires on a re-run as well as on the
  // disposer, so `effect(() => createResource(() => fetch(`/api/u/${id()}`)))`
  // destroys the previous resource on each `id` change instead of leaking one
  // per run. The resource still must not outlive that run: hold it in a
  // `createRoot` if it should. See the README's Async State section.
  onCleanup(() => engine.destroy());

  return handle;
}
