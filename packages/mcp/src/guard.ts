/** @codex { "id": "pithy.mcp.guard", "title": "MCP Input Guard", "category": "feature", "risk": "high" } */

import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** @codexApi {"parent":"pithy.mcp.guard","name":"GuardLimits","stability":"experimental","signature":"interface GuardLimits { maxDepth: number; maxValues: number; maxChars: number }"} */
/** The bounds {@link guardInput} enforces. */
export interface GuardLimits {
  /** Deepest nesting of objects and arrays. */
  maxDepth: number;
  /** Most values, counting every object, array and primitive. */
  maxValues: number;
  /** Most characters, summed over every string and key. */
  maxChars: number;
}

// The limits every tool call is held to.
const DEFAULT_GUARD_LIMITS: GuardLimits = {
  maxDepth: 32,
  maxValues: 20_000,
  maxChars: 2_000_000,
};

/** @codexApi {"parent":"pithy.mcp.guard","name":"GuardError","stability":"experimental","signature":"class GuardError extends Error"} */
/** Thrown by {@link guardInput}; the message names the offending path. */
export class GuardError extends Error {
  override name = 'GuardError';
}

const isPlain = (v: object) => {
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * Rejects a value that is not plain JSON data, before any schema parses it.
 *
 * Forbids own keys `__proto__`, `constructor` and `prototype` at any depth,
 * symbol keys and values, functions, and objects other than plain objects and
 * arrays, and caps depth, value count and total characters.
 *
 * @param value - Raw tool arguments.
 * @param limits - The bounds to hold `value` to.
 * @throws {GuardError} On the first violation found.
 */
/** @codexApi {"parent":"pithy.mcp.guard","name":"guardInput","stability":"experimental","signature":"(value: unknown, limits?: GuardLimits) => void"} */
export function guardInput(
  value: unknown,
  limits: GuardLimits = DEFAULT_GUARD_LIMITS
): void {
  let values = 0;
  let chars = 0;
  const fail = (path: string, why: string): never => {
    throw new GuardError(`${path || 'arguments'}: ${why}`);
  };
  const visit = (v: unknown, path: string, depth: number): void => {
    if (++values > limits.maxValues)
      fail('arguments', `more than ${limits.maxValues} values`);
    switch (typeof v) {
      case 'string':
        chars += v.length;
        if (chars > limits.maxChars)
          fail('arguments', `more than ${limits.maxChars} characters`);
        return;
      case 'number':
      case 'boolean':
      case 'undefined':
        return;
      case 'function':
        return fail(path, 'a function is not allowed');
      case 'symbol':
        return fail(path, 'a symbol is not allowed');
      case 'bigint':
        return fail(path, 'a bigint is not allowed');
    }
    if (v === null) return;
    if (depth > limits.maxDepth)
      fail(path, `nested deeper than depth ${limits.maxDepth}`);
    const obj = v as object;
    if (Array.isArray(obj)) {
      if (Object.getPrototypeOf(obj) !== Array.prototype)
        fail(path, 'not a plain array');
      obj.forEach((item, i) => visit(item, `${path}[${i}]`, depth + 1));
      return;
    }
    if (!isPlain(obj)) fail(path, 'not a plain object');
    if (Object.getOwnPropertySymbols(obj).length > 0)
      fail(path, 'a symbol key is not allowed');
    for (const key of Object.getOwnPropertyNames(obj)) {
      const at = path ? `${path}.${key}` : key;
      if (FORBIDDEN_KEYS.has(key)) fail(at, `the key "${key}" is not allowed`);
      chars += key.length;
      if (chars > limits.maxChars)
        fail('arguments', `more than ${limits.maxChars} characters`);
      visit((obj as Record<string, unknown>)[key], at, depth + 1);
    }
  };
  visit(value, '', 0);
}

type Message = { method?: unknown; id?: unknown; params?: unknown };

/** The raw payload of a request this server guards, or `undefined`. */
function guardedPayload(msg: Message): { value: unknown } | undefined {
  const params = msg.params as Record<string, unknown> | undefined;
  if (msg.method === 'tools/call') return { value: params?.arguments };
  if (msg.method === 'resources/read') return { value: params };
  return undefined;
}

/**
 * Wraps a transport so that every `tools/call` (and `resources/read`) is run
 * through {@link guardInput} as it arrives, before the SDK's schemas parse
 * it. A rejected request is answered with JSON-RPC error -32602 and is never
 * passed on.
 *
 * @param inner - The transport to read from.
 * @returns A transport to hand to `McpServer.connect`.
 */
/** @codexApi {"parent":"pithy.mcp.guard","name":"guardTransport","stability":"experimental","signature":"(inner: Transport) => Transport"} */
export function guardTransport(inner: Transport): Transport {
  const outer: Transport = {
    start: () => inner.start(),
    send: (message, options) => inner.send(message, options),
    close: () => inner.close(),
    get sessionId() {
      return inner.sessionId;
    },
  };
  if (inner.setProtocolVersion) {
    outer.setProtocolVersion = version => inner.setProtocolVersion?.(version);
  }
  inner.onclose = () => outer.onclose?.();
  inner.onerror = error => outer.onerror?.(error);
  inner.onmessage = (message, extra) => {
    const payload = guardedPayload(message as Message);
    if (payload) {
      try {
        guardInput(payload.value);
      } catch (e) {
        if (!(e instanceof GuardError)) throw e;
        const id = (message as Message).id;
        if (typeof id === 'string' || typeof id === 'number') {
          const reply: JSONRPCMessage = {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Rejected input: ${e.message}` },
          };
          void inner.send(reply);
        }
        return;
      }
    }
    outer.onmessage?.(message, extra);
  };
  return outer;
}
