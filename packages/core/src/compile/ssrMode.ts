/** @codex
{
  "id": "pithy.runtime.ssr-mode",
  "title": "SSR Mode Detection",
  "category": "runtime"
}
*/

import { pithyGlobals } from '../types/globals';

/**
 * Checks if the current execution is in SSR (Server-Side Rendering) mode.
 *
 * The SSR package sets `globalThis.__PITHY_SSR__` when the environment is active.
 * Core binding functions check this flag to skip reactive effects and evaluate
 * directives synchronously during SSR.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-mode","name":"isSSRMode","stability":"stable","signature":"() => boolean"} */
export function isSSRMode(): boolean {
  return !!pithyGlobals().__PITHY_SSR__;
}
