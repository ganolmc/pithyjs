/** @codex
{
  "id": "pithy.core.resource.action",
  "title": "Async Action Primitive",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * `createAction` — reactive async write (a mutation, triggered explicitly).
 *
 * Named `createAction` rather than `createMutation` on purpose: "mutation" is
 * already taken by the site-builder vocabulary (`mutation-vocabulary.ts`,
 * mutation envelopes, the mutation executor) and reusing it here would make
 * two unrelated concepts share a word.
 *
 * @module runtime/resource/createAction
 */

import { onCleanup } from '@pithyjs/signals';
import { createAsyncEngine, DROPPED } from './engine';
import type {
  ActionHandle,
  ActionOptions,
  ActionPerformer,
  ActionResult,
} from './types';

/**
 * Create a reactive async action.
 *
 * Unlike {@link createResource} an action never runs on its own — only an
 * explicit `run()` triggers it — and by default a concurrent `run()` is dropped
 * rather than restarted, so a double-clicked submit button fires once.
 *
 * There is no static-generation special case: an action only runs from an
 * explicit call, and prerendering never calls one, so there is no auto-run to
 * suppress.
 *
 * @typeParam T - Type of the resolved data.
 * @typeParam A - Tuple of arguments forwarded from `run()` to the performer.
 * @typeParam E - Type of the carried error (`unknown` by default).
 * @param performer - Function performing the side effect.
 * @param options - Behaviour options, see {@link ActionOptions}.
 * @returns An {@link ActionHandle} whose `destroy()` MUST be called from the
 *   owning component's cleanup.
 *
 * @example
 * ```ts
 * const save = createAction((draft: Draft) =>
 *   fetch('/api/posts', { method: 'POST', body: JSON.stringify(draft) })
 * );
 *
 * const result = await save.run(draft);
 * if (result.ok) toast('Saved');
 * else if (!result.dropped) toast(String(result.error));
 *
 * onDestroy(() => save.destroy());
 * ```
 */
/** @codexApi {"parent":"pithy.core.resource.action","name":"createAction","stability":"stable","signature":"<T, A extends unknown[] = [], E = unknown>(performer: ActionPerformer<T, A>, options?: ActionOptions) => ActionHandle<T, A, E>"} */
export function createAction<T, A extends unknown[] = [], E = unknown>(
  performer: ActionPerformer<T, A>,
  options: ActionOptions = {}
): ActionHandle<T, A, E> {
  const { overlap = 'drop', keepPreviousData = true } = options;

  const engine = createAsyncEngine<T, E>({ keepPreviousData });

  /**
   * Perform the action.
   *
   * DIVERGENCE, ON PURPOSE: this RESOLVES a discriminated {@link ActionResult}
   * instead of rejecting. The house convention for async elsewhere in this repo
   * is to reject — the router's `executeLoader()` does. A failed mutation,
   * though, is an ordinary UI state (show the message, keep the form filled),
   * not an exception; making it reject forces a try/catch around every submit
   * handler and loses the type of the error. Rejections stay reserved for bugs.
   *
   * The performer receives only the caller's arguments — no `AbortSignal`. A
   * variadic argument tuple leaves no unambiguous slot for one, and adding it
   * would wreck inference of `A` for the common signal-less case. Correctness
   * does not depend on it: the engine's generation counter already guarantees a
   * superseded or destroyed run can never write state.
   */
  function run(...args: A): Promise<ActionResult<T, E>> {
    // Guards on whether a PERFORMER is still running, not on whether we still
    // want its result. `reset()` clears the latter — that is its job — but the
    // POST it abandoned is still in flight, and an action's performer never
    // receives the AbortSignal, so nothing stops it. Guarding on `isInFlight()`
    // meant Save -> dismiss error (reset) -> Save sent two concurrent requests
    // and could create a duplicate record: precisely what 'drop' prevents.
    if (overlap === 'drop' && engine.hasRunningTask()) {
      return Promise.resolve(DROPPED);
    }
    return engine.execute(() => performer(...args));
  }

  const handle: ActionHandle<T, A, E> = {
    data: engine.data,
    error: engine.error,
    status: engine.status,
    // Plain accessor rather than computed() — see createResource.ts.
    pending: () => engine.status() === 'loading',
    run,
    reset: engine.reset,
    destroy: engine.destroy,
  };

  // Best effort only — onCleanup() outside an effect is a silent no-op. Under
  // an owner it fires on a re-run as well as on the disposer, so an action
  // built inside an effect is destroyed when that effect re-runs. See
  // createResource.ts and the README for detail.
  onCleanup(() => engine.destroy());

  return handle;
}
