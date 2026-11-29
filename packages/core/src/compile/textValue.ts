/** @codex
{
  "id": "pithy.runtime.dom-safety",
  "title": "DOM Text Safety",
  "category": "runtime"
}
*/

/**
 * Coerce an interpolated value to display text for a DOM **text node**
 * (`.nodeValue` / `.textContent`).
 *
 * Text nodes are inherently XSS-safe: the browser stores the string as literal
 * character data and never parses it as markup. So `{{ expr }}` interpolations
 * must NOT be HTML-escaped — escaping turns `>` into `&gt;`, which then renders
 * as the *visible* text `&gt;` (e.g. a TS signature `() => Promise<void>` shows
 * as `() =&gt; Promise&lt;void&gt;`). Assigning the raw string is both correct
 * and safe: `textNode.nodeValue = '<img onerror=…>'` creates a text node, not
 * an element.
 *
 * Internal helper — not part of the public package API (intentionally absent
 * from the barrel / package exports).
 *
 * @param input - Any value being interpolated into a text node
 * @returns The value as a plain string (no HTML escaping)
 */
/** @codexApi {"parent":"pithy.runtime.dom-safety","name":"toTextValue","stability":"internal","signature":"(input: unknown) => string"} */
export function toTextValue(input: unknown): string {
  return String(input);
}
