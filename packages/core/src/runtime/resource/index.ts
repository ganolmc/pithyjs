/** @codex
{
  "id": "pithy.core.resource.barrel",
  "title": "Async State Primitive Barrel",
  "category": "runtime"
}
*/

/**
 * Public surface of the async-state primitives.
 *
 * `engine.ts` is intentionally NOT re-exported — it is an internal seam shared
 * by the two primitives, not API.
 *
 * @module runtime/resource
 */

export { createResource } from './createResource';
export { createAction } from './createAction';
export type {
  ResourceStatus,
  ResourceFetcher,
  ResourceOptions,
  ResourceHandle,
  ActionPerformer,
  ActionOverlap,
  ActionOptions,
  ActionHandle,
  ActionResult,
} from './types';
