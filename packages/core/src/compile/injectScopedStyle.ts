/** @codex
{
  "id": "pithy.compiler.scoped-styles",
  "title": "Scoped CSS Style Injector",
  "category": "compiler"
}
*/

/**
 * A Set to track injected styles and avoid duplicate <style> tags.
 */
const injectedStyles = new Set<string>();

/**
 * Rewrites CSS selectors to scope them with a unique attribute (e.g., `[data-scope-xxxx]`) and injects them into the DOM.
 *
 * @param css - Raw CSS string from the component
 * @param scopeId - Unique scope ID used to prefix selectors (e.g., `pithy-abc123`)
 */
/** @codexApi {"parent":"pithy.compiler.scoped-styles","name":"injectScopedStyle","stability":"stable","signature":"(css: string, scopeId: string) => void"} */
export function injectScopedStyle(css: string, scopeId: string): void {
  const scopedCss = scopeCss(css, scopeId);

  if (injectedStyles.has(scopedCss)) return; // Avoid reinjecting same style
  injectedStyles.add(scopedCss);

  const style = document.createElement('style');
  style.textContent = scopedCss;
  document.head.appendChild(style);
}

/**
 * Prefixes all top-level CSS selectors with a scoped attribute selector.
 * This ensures styles apply only to elements within the component.
 *
 * Example:
 *   Input:  "p { color: red; }", scopeId = "abc123"
 *   Output: "p[data-scope="abc123"] { color: red; }"
 *
 * @param css - Raw CSS string
 * @param scopeId - Unique ID used as a data-scope attribute value
 * @returns Scoped CSS string
 */
/** @codexApi {"parent":"pithy.compiler.scoped-styles","name":"scopeCss","stability":"stable","signature":"(css: string, scopeId: string) => string"} */
function scopeCss(css: string, scopeId: string): string {
  return css.replace(/(^|\})\s*([^{}]+)\s*\{/g, (_, sep, selector) => {
    const scoped = selector
      .split(',')
      .map((s: string) => `${s.trim()}[data-scope="${scopeId}"]`)
      .join(', ');
    return `${sep} ${scoped} {`;
  });
}
