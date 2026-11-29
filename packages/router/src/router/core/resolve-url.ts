/** @codex
{
  "id": "pithy.router.core.resolve-url",
  "title": "Router URL Resolution",
  "category": "runtime"
}
*/

/** @codexApi {"parent":"pithy.router.core.resolve-url","name":"resolveUrl","stability":"internal","signature":"function resolveUrl(href: string): URL"} */
/**
 * Resolve an href the way the browser resolves a link on this page: against
 * the document base URL, which is the current URL unless `<base>` sets one.
 */
export function resolveUrl(href: string): URL {
  return new URL(href, document.baseURI || window.location.href);
}
