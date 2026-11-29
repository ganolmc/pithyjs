/** @codex
{
  "id": "pithy.compiler.expression",
  "title": "Expression Compiler",
  "category": "compiler"
}
*/

/** @codexApi {"parent":"pithy.compiler.expression","name":"compileExpression","stability":"stable","signature":"<T = unknown>(expr: string, ctx: Record<string, unknown>, fallback?: T) => () => T"} */
export function compileExpression<T = unknown>(
  expr: string,
  ctx: Record<string, unknown>,
  fallback?: T
): () => T {
  // Handle empty expressions
  if (!expr || expr.trim() === '') {
    return () => fallback as T;
  }

  try {
    // eslint-disable-next-line no-new-func -- JIT template expression evaluation is a core framework feature
    const fn = new Function('ctx', `with(ctx) { return (${expr}) }`) as (
      ctx: Record<string, unknown>
    ) => T;
    return () => fn(ctx);
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn(`[PithyJS] ❌ Failed to compile expression "${expr}":`, err);
    }
    return () => fallback as T;
  }
}
