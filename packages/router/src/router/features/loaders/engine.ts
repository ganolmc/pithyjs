/** @codex
{
  "id": "pithy.router.loader.engine",
  "title": "Pure Loader Execution Engine Utilities",
  "category": "runtime"
}
*/

import type { QueryParams } from '../../core/types';
import { combineAbortSignals } from '../../core/utils';

/** @codexApi {"parent":"pithy.router.loader.engine","name":"generateQueryKey","stability":"stable","signature":"(query: QueryParams) => string"} */
/**
 * Generate query key for caching (stable sort for consistent keys)
 * Pure function extracted from LoaderManager
 */
export function generateQueryKey(query: QueryParams): string {
  const keys = Object.keys(query).sort();
  const pairs = keys.map(key => {
    const value = query[key];
    if (Array.isArray(value)) {
      return `${key}=${value.sort().join(',')}`;
    }
    return `${key}=${value}`;
  });
  return pairs.join('&');
}

// Re-export combineAbortSignals for backward compatibility
export { combineAbortSignals };
