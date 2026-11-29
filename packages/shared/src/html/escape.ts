/** @codex
{
  "id": "pithy.shared.html.escape",
  "title": "HTML Escape Utilities",
  "category": "runtime"
}
*/

/**
 * Escapes HTML special characters to prevent XSS attacks.
 *
 * This is the string-based version suitable for:
 * - Server-side rendering (no DOM available)
 * - Isomorphic code that runs in both environments
 * - Pre-rendering scenarios
 *
 * For browser-only code, the DOM-based approach in @pithyjs/core
 * (using textContent/innerHTML) is equally safe but this works everywhere.
 *
 * @param str - String to escape
 * @returns HTML-safe string
 *
 * @example
 * ```ts
 * escapeHtml('<script>alert("xss")</script>')
 * // Returns: '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
 * ```
 */
/** @codexApi {"parent":"pithy.shared.html.escape","name":"escapeHtml","stability":"stable","signature":"(str: string) => string"} */
export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}
