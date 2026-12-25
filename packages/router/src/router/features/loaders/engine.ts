/** @codex
{
  "id": "pithy.router.loader.engine",
  "title": "Pure Loader Execution Engine Utilities",
  "category": "runtime"
}
*/

import type { QueryParams } from '../../core/types';
import { combineAbortSignals } from '../../core/utils';

const encode = (text: string): string => {
  try {
    return encodeURIComponent(text);
  } catch {
    // Half of a surrogate pair. Encoded text never contains `%u`.
    return `%u${encodeURIComponent(JSON.stringify(text))}`;
  }
};

/** @codexApi {"parent":"pithy.router.loader.engine","name":"generateQueryKey","stability":"stable","signature":"(query: QueryParams) => string"} */
/**
 * Generate query key for caching (stable sort for consistent keys)
 * Pure function extracted from LoaderManager
 */
export function generateQueryKey(query: QueryParams): string {
  // Encoded, so that `?q=a%26x%3Db` and `?q=a&x=b` differ.
  return Object.keys(query)
    .sort()
    .map(key => {
      const values = [query[key] ?? ''].flat();
      // An empty list is not an empty value; encoded text never has `%l`.
      return values.length
        ? `${encode(key)}=${values.map(encode).join(',')}`
        : `%list${encode(key)}`;
    })
    .join('&');
}

// Re-export combineAbortSignals for backward compatibility
export { combineAbortSignals };
