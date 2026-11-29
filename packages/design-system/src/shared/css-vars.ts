/** @codex
{
  "id": "pithy.design-system.shared.css-vars",
  "title": "CSS Variable Writer",
  "category": "runtime"
}
*/

/**
 * The one place the design system writes a variable record onto an element.
 *
 * Every runtime manager ends with the same loop over `setProperty`. Keeping one
 * implementation means a change to *how* variables are written — batching, a
 * priority flag, a `CSSStyleDeclaration` fast path — lands everywhere at once
 * instead of drifting between categories.
 *
 * @param element - Element whose inline style receives the variables.
 * @param vars - CSS custom property name → value.
 */
/** @codexApi {"parent":"pithy.design-system.shared.css-vars","name":"writeCssVars","stability":"stable","signature":"(element: HTMLElement, vars: Record<string, string>) => void"} */
export function writeCssVars(
  element: HTMLElement,
  vars: Record<string, string>
): void {
  for (const [name, value] of Object.entries(vars)) {
    element.style.setProperty(name, value);
  }
}
