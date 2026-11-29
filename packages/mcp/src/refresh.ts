/** @codex { "id": "pithy.mcp.refresh", "title": "MCP Knowledge Refresh", "category": "feature", "risk": "low" } */

import type { Knowledge } from './knowledge.js';

/**
 * Repo-mode knowledge that rebuilds itself once it is older than `maxAgeMs`,
 * so an annotation edit reaches the next call without a restart. Concurrent
 * calls share one rebuild; a failed rebuild keeps the last knowledge.
 *
 * @param first - The knowledge built at startup.
 * @param build - Builds it again.
 * @param maxAgeMs - How old it may get before a call rebuilds it.
 * @param now - The clock.
 * @returns The current knowledge, on each call.
 */
/** @codexApi {"parent":"pithy.mcp.refresh","name":"refreshing","stability":"experimental","signature":"(first: Knowledge, build: () => Promise<Knowledge>, maxAgeMs?: number, now?: () => number) => () => Promise<Knowledge>"} */
export function refreshing(
  first: Knowledge,
  build: () => Promise<Knowledge>,
  maxAgeMs = 5000,
  now: () => number = Date.now
): () => Promise<Knowledge> {
  let current = first;
  let builtAt = now();
  let pending: Promise<Knowledge> | undefined;
  return () => {
    if (now() - builtAt <= maxAgeMs) return Promise.resolve(current);
    pending ??= build().then(
      k => {
        current = k;
        builtAt = now();
        pending = undefined;
        return k;
      },
      (e: unknown) => {
        console.error(
          `pithy-mcp: rebuild failed, serving the last knowledge: ${(e as Error).message}`
        );
        builtAt = now();
        pending = undefined;
        return current;
      }
    );
    return pending;
  };
}
