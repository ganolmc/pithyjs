/** @codex
{
  "id": "pithy.ssr.server.serialization",
  "title": "SSR Data Serialization",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - SSR Data Serialization
 *
 * Serializes and deserializes loader data for client hydration.
 * Handles special types like Date, BigInt, Map, Set, RegExp, and Error.
 */

import { isDev } from './utils.js';

// =============================================================================
// Constants
// =============================================================================

/**
 * Marker prefix for serialized types.
 * Uses a unique prefix to avoid collision with user data.
 */
const MARKER_PREFIX = '$ssr$';

/** Type markers for serialization */
const MARKERS = {
  DATE: `${MARKER_PREFIX}date`,
  BIGINT: `${MARKER_PREFIX}bigint`,
  MAP: `${MARKER_PREFIX}map`,
  SET: `${MARKER_PREFIX}set`,
  REGEXP: `${MARKER_PREFIX}regexp`,
  ERROR: `${MARKER_PREFIX}error`,
} as const;

// =============================================================================
// Types
// =============================================================================

/**
 * Serialized loader data result
 */
export interface SerializedLoaderData {
  /** Serialized data */
  data: Record<string, unknown>;
  /** Warnings about filtered values */
  warnings?: SerializationWarning[];
}

/**
 * Warning about a value that couldn't be serialized
 */
export interface SerializationWarning {
  /** Path to the value */
  path: string;
  /** Type of the value */
  type: string;
  /** Reason it was filtered */
  reason: string;
}

// =============================================================================
// Serialization
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.serialization","name":"serializeLoaderData","stability":"stable","signature":"(data: Record<string, unknown>) => SerializedLoaderData"} */
/**
 * Serialize loader data for client hydration
 *
 * Handles circular references and non-serializable values.
 *
 * @param data - Loader data to serialize
 * @returns Serialized data safe for JSON embedding
 *
 * @example
 * ```ts
 * const serialized = serializeLoaderData(loaderData);
 * const json = JSON.stringify(serialized);
 * ```
 */
export function serializeLoaderData(
  data: Record<string, unknown>
): SerializedLoaderData {
  const warnings: SerializationWarning[] = [];
  const serialized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    // Use a fresh ancestry set for each top-level key
    const result = serializeValue(value, [key], new WeakSet());
    serialized[key] = result.value;
    warnings.push(...result.warnings);
  }

  return {
    data: serialized,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

/**
 * Serialize a single value, handling non-serializable types.
 *
 * The `ancestry` WeakSet tracks only the current path (stack) to detect
 * true circular references. Shared references (same object appearing in
 * multiple places) are allowed and serialized as duplicates.
 */
function serializeValue(
  value: unknown,
  path: string[],
  ancestry: WeakSet<object>
): { value: unknown; warnings: SerializationWarning[] } {
  const warnings: SerializationWarning[] = [];
  const pathStr = path.join('.');

  // Handle primitives
  if (value === null || value === undefined) {
    return { value, warnings };
  }

  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return { value, warnings };
  }

  // Handle non-serializable types
  if (typeof value === 'function') {
    warnings.push({
      path: pathStr,
      type: 'function',
      reason: 'Functions cannot be serialized',
    });
    return { value: undefined, warnings };
  }

  if (typeof value === 'symbol') {
    warnings.push({
      path: pathStr,
      type: 'symbol',
      reason: 'Symbols cannot be serialized',
    });
    return { value: undefined, warnings };
  }

  if (typeof value === 'bigint') {
    // Convert BigInt to string with marker
    return { value: { [MARKERS.BIGINT]: value.toString() }, warnings };
  }

  // Handle objects
  if (typeof value === 'object') {
    // Check for circular references (only in current ancestry/stack)
    if (ancestry.has(value)) {
      warnings.push({
        path: pathStr,
        type: 'circular',
        reason: 'Circular reference detected',
      });
      return { value: undefined, warnings };
    }

    // Add to ancestry before recursing
    ancestry.add(value);

    try {
      // Handle Date
      if (value instanceof Date) {
        return { value: { [MARKERS.DATE]: value.toISOString() }, warnings };
      }

      // Handle Map
      if (value instanceof Map) {
        const entries = Array.from(value.entries());
        const serializedEntries: [unknown, unknown][] = [];

        for (const [k, v] of entries) {
          const keyResult = serializeValue(k, [...path, `Map.key`], ancestry);
          const valResult = serializeValue(
            v,
            [...path, `Map[${String(k)}]`],
            ancestry
          );
          warnings.push(...keyResult.warnings, ...valResult.warnings);
          serializedEntries.push([keyResult.value, valResult.value]);
        }

        return { value: { [MARKERS.MAP]: serializedEntries }, warnings };
      }

      // Handle Set
      if (value instanceof Set) {
        const items = Array.from(value);
        const serializedItems: unknown[] = [];

        for (let i = 0; i < items.length; i++) {
          const result = serializeValue(
            items[i],
            [...path, `Set[${i}]`],
            ancestry
          );
          warnings.push(...result.warnings);
          serializedItems.push(result.value);
        }

        return { value: { [MARKERS.SET]: serializedItems }, warnings };
      }

      // Handle RegExp
      if (value instanceof RegExp) {
        return {
          value: {
            [MARKERS.REGEXP]: { source: value.source, flags: value.flags },
          },
          warnings,
        };
      }

      // Handle Error
      if (value instanceof Error) {
        return {
          value: {
            [MARKERS.ERROR]: {
              name: value.name,
              message: value.message,
              stack: isDev() ? value.stack : undefined,
            },
          },
          warnings,
        };
      }

      // Handle arrays
      if (Array.isArray(value)) {
        const serializedArray: unknown[] = [];

        for (let i = 0; i < value.length; i++) {
          const result = serializeValue(
            value[i],
            [...path, String(i)],
            ancestry
          );
          warnings.push(...result.warnings);
          serializedArray.push(result.value);
        }

        return { value: serializedArray, warnings };
      }

      // Handle plain objects
      const serializedObj: Record<string, unknown> = {};

      for (const [k, v] of Object.entries(value)) {
        const result = serializeValue(v, [...path, k], ancestry);
        warnings.push(...result.warnings);
        serializedObj[k] = result.value;
      }

      return { value: serializedObj, warnings };
    } finally {
      // Remove from ancestry after processing (allows shared references)
      ancestry.delete(value);
    }
  }

  // Unknown type - filter out
  warnings.push({
    path: pathStr,
    type: typeof value,
    reason: `Unknown type: ${typeof value}`,
  });

  return { value: undefined, warnings };
}

// =============================================================================
// Deserialization (Client-side)
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.serialization","name":"deserializeLoaderData","stability":"stable","signature":"(data: Record<string, unknown>) => Record<string, unknown>"} */
/**
 * Deserialize loader data on the client
 *
 * Restores special types (Date, Map, Set, etc.) from their serialized form.
 *
 * @param data - Serialized loader data
 * @returns Deserialized data with restored types
 */
export function deserializeLoaderData(
  data: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    result[key] = deserializeValue(value);
  }

  return result;
}

/**
 * Deserialize a single value.
 * Includes error handling for malformed data.
 */
function deserializeValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value !== 'object') {
    return value;
  }

  // Handle special serialized types (using namespaced markers)
  const obj = value as Record<string, unknown>;

  // Check for Date marker
  if (MARKERS.DATE in obj && typeof obj[MARKERS.DATE] === 'string') {
    return new Date(obj[MARKERS.DATE] as string);
  }

  // Check for BigInt marker (with error handling)
  if (MARKERS.BIGINT in obj && typeof obj[MARKERS.BIGINT] === 'string') {
    try {
      return BigInt(obj[MARKERS.BIGINT] as string);
    } catch {
      // Return the string value if BigInt parsing fails
      return obj[MARKERS.BIGINT];
    }
  }

  // Check for Map marker
  if (MARKERS.MAP in obj && Array.isArray(obj[MARKERS.MAP])) {
    return new Map(
      (obj[MARKERS.MAP] as [unknown, unknown][]).map(([k, v]) => [
        deserializeValue(k),
        deserializeValue(v),
      ])
    );
  }

  // Check for Set marker
  if (MARKERS.SET in obj && Array.isArray(obj[MARKERS.SET])) {
    return new Set((obj[MARKERS.SET] as unknown[]).map(deserializeValue));
  }

  // Check for RegExp marker (with error handling for ReDoS protection)
  if (MARKERS.REGEXP in obj) {
    const r = obj[MARKERS.REGEXP] as { source: string; flags: string };
    try {
      return new RegExp(r.source, r.flags);
    } catch {
      // Return a safe fallback if RegExp construction fails
      return { source: r.source, flags: r.flags };
    }
  }

  // Check for Error marker
  if (MARKERS.ERROR in obj) {
    const e = obj[MARKERS.ERROR] as {
      name: string;
      message: string;
      stack?: string;
    };
    const error = new Error(e.message);
    error.name = e.name;
    if (e.stack) error.stack = e.stack;
    return error;
  }

  // Handle arrays
  if (Array.isArray(value)) {
    return value.map(deserializeValue);
  }

  // Handle plain objects
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    result[k] = deserializeValue(v);
  }
  return result;
}
