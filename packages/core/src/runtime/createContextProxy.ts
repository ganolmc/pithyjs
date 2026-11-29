/** @codex
{
  "id": "pithy.runtime.context",
  "title": "Context Proxy System",
  "category": "runtime"
}
*/

// Wraps local variables, props, signals, and functions into one unified context.
/** @codexApi {"parent":"pithy.runtime.context","name":"createContextProxy","stability":"stable","signature":"(contexts: Record<string, unknown>[]) => Record<string, unknown>"} */
export function createContextProxy(
  contexts: Record<string, unknown>[]
): Record<string, unknown> {
  return new Proxy(
    {},
    {
      get(_, key: string | symbol) {
        for (const ctx of contexts) {
          if (key in ctx) {
            return ctx[key as keyof typeof ctx];
          }
        }

        if (import.meta.env?.DEV) {
          if (typeof key !== 'symbol') {
            console.warn(`[pithy] Context key not found: ${key}`);
          }
        }

        return undefined;
      },
      has(_, key: string) {
        return contexts.some(ctx => key in ctx);
      },

      ownKeys(_) {
        const allKeys = new Set<string | symbol>();

        for (const ctx of contexts) {
          Reflect.ownKeys(ctx).forEach(key => allKeys.add(key));
        }

        return Array.from(allKeys);
      },

      getOwnPropertyDescriptor(_, key) {
        for (const ctx of contexts) {
          if (Object.prototype.hasOwnProperty.call(ctx, key)) {
            return Object.getOwnPropertyDescriptor(ctx, key);
          }
        }
        return undefined;
      },
    }
  );
}
