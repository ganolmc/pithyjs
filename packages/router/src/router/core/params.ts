/** @codex
{
  "id": "pithy.router.core.params",
  "title": "Parameter Parsing and Query String Utilities",
  "category": "runtime"
}
*/

import type { RouteParams, QueryParams } from './types';

/** @codexApi {"parent":"pithy.router.core.params","name":"parseQueryParams","stability":"stable","signature":"(search: string) => QueryParams"} */
/**
 * Parse query parameters from URL search string
 * Handles multi-value parameters (e.g., ?tag=foo&tag=bar becomes tag: ['foo', 'bar'])
 *
 * @param search - URL search string (e.g., "?foo=bar&baz=qux")
 * @returns Parsed query parameters object
 *
 * @example
 * parseQueryParams("?name=John&age=30") // { name: "John", age: "30" }
 * parseQueryParams("?tag=a&tag=b") // { tag: ["a", "b"] }
 */
export function parseQueryParams(search: string): QueryParams {
  const params: QueryParams = {};
  const urlParams = new URLSearchParams(search);

  for (const [key, value] of urlParams.entries()) {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      // Handle multiple values for same key
      if (Array.isArray(params[key])) {
        (params[key] as string[]).push(value);
      } else {
        params[key] = [params[key] as string, value];
      }
    } else {
      params[key] = value;
    }
  }

  return params;
}

/** @codexApi {"parent":"pithy.router.core.params","name":"stringifyQueryParams","stability":"stable","signature":"(params: QueryParams) => string"} */
/**
 * Convert query parameters object to URL search string
 * Handles arrays as multiple parameters with the same key
 *
 * @param params - Query parameters object
 * @returns URL search string (without leading ?)
 *
 * @example
 * stringifyQueryParams({ name: "John", age: "30" }) // "name=John&age=30"
 * stringifyQueryParams({ tag: ["a", "b"] }) // "tag=a&tag=b"
 */
export function stringifyQueryParams(params: QueryParams): string {
  const urlParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      // Add each array value as separate parameter
      for (const v of value) {
        urlParams.append(key, v);
      }
    } else if (value !== undefined && value !== null) {
      urlParams.append(key, String(value));
    }
  }

  return urlParams.toString();
}

/** @codexApi {"parent":"pithy.router.core.params","name":"decodeParam","stability":"stable","signature":"(value: string) => string"} */
/**
 * Decode a single route parameter value
 * Handles percent-encoded values and special characters
 *
 * @param value - Encoded parameter value
 * @returns Decoded parameter value
 *
 * @example
 * decodeParam("hello%20world") // "hello world"
 * decodeParam("user%2F123") // "user/123"
 */
export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch (err) {
    // If decoding fails, return original value
    if (
      typeof window !== 'undefined' &&
      (import.meta as { hot?: unknown }).hot
    ) {
      console.warn(`Failed to decode parameter: ${value}`, err);
    }
    return value;
  }
}

/** @codexApi {"parent":"pithy.router.core.params","name":"encodeParam","stability":"stable","signature":"(value: string | number | boolean) => string"} */
/**
 * Encode a route parameter value for use in URLs
 *
 * @param value - Parameter value to encode
 * @returns Encoded parameter value
 *
 * @example
 * encodeParam("hello world") // "hello%20world"
 * encodeParam("user/123") // "user%2F123"
 */
export function encodeParam(value: string | number | boolean): string {
  return encodeURIComponent(String(value));
}

/** @codexApi {"parent":"pithy.router.core.params","name":"mergeParams","stability":"stable","signature":"(...paramSets: RouteParams[]) => RouteParams"} */
/**
 * Merge multiple parameter objects with proper precedence
 * Later parameters override earlier ones
 *
 * @param paramSets - Parameter objects to merge
 * @returns Merged parameters object
 *
 * @example
 * mergeParams({ a: "1" }, { b: "2" }) // { a: "1", b: "2" }
 * mergeParams({ a: "1" }, { a: "2" }) // { a: "2" } (last wins)
 */
export function mergeParams(...paramSets: RouteParams[]): RouteParams {
  return Object.assign({}, ...paramSets);
}

/** @codexApi {"parent":"pithy.router.core.params","name":"coerceParam","stability":"stable","signature":"(value: string | string[], type: 'string' | 'number' | 'boolean') => string | number | boolean | (string | number | boolean)[]"} */
/**
 * Coerce a parameter value to a specific type
 * Useful for converting string parameters to numbers, booleans, etc.
 *
 * @param value - Parameter value (string or array of strings)
 * @param type - Target type ("string" | "number" | "boolean")
 * @returns Coerced value
 *
 * @example
 * coerceParam("123", "number") // 123
 * coerceParam("true", "boolean") // true
 * coerceParam(["1", "2"], "number") // [1, 2]
 */
export function coerceParam(
  value: string | string[],
  type: 'string' | 'number' | 'boolean'
): string | number | boolean | (string | number | boolean)[] {
  if (Array.isArray(value)) {
    return value.map(v => coerceParam(v, type)) as (
      | string
      | number
      | boolean
    )[];
  }

  switch (type) {
    case 'number': {
      const num = Number(value);
      return isNaN(num) ? value : num;
    }
    case 'boolean':
      return value === 'true' || value === '1' || value === 'yes';
    case 'string':
    default:
      return value;
  }
}
