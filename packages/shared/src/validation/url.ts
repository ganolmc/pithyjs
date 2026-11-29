/** @codex
{
  "id": "pithy.shared.validation.url",
  "title": "URL Safety Validation",
  "category": "runtime"
}
*/

/**
 * A value with a scheme must use `https:`, `http:`, `mailto:` or `tel:`.
 * Anything else is resolved against `RELATIVE_BASE` and must keep its origin,
 * unless it is a protocol-relative `//host` link.
 */
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const SAFE_SCHEME_RE = /^(https?|mailto|tel):/i;
const RELATIVE_RE = /^(\/|#|\?|\.{1,2}\/)/;
const PROTOCOL_RELATIVE_RE = /^\/\/[^/\\]/;
const RELATIVE_BASE = 'https://relative.invalid/a/b/';
const RELATIVE_ORIGIN = new URL(RELATIVE_BASE).origin;

/**
 * Strip ASCII control characters (0x00-0x1F, 0x7F) and trim whitespace, so a
 * scheme split by them ("java\nscript:") is still seen. Internal on purpose:
 * callers assign the raw href, because stripping can create a `//host` that
 * the raw value does not have.
 */
function sanitizeHref(href: string): string {
  let out = '';
  for (let i = 0; i < href.length; i++) {
    const code = href.charCodeAt(i);
    if (code > 0x1f && code !== 0x7f) out += href[i];
  }
  return out.trim();
}

/**
 * Returns `true` when `href` starts with a safe protocol or is a
 * relative/fragment/query-only URL.
 *
 * Use before setting `element.href` with user- or LLM-provided values.
 *
 * @example
 * ```ts
 * isSafeHref('https://example.com')      // true
 * isSafeHref('mailto:hi@example.com')    // true
 * isSafeHref('/about')                   // true
 * isSafeHref('#section')                 // true
 * isSafeHref('./about')                  // true
 * isSafeHref('../docs')                  // true
 * isSafeHref('//cdn.example.com/x.js')  // true
 * isSafeHref('/\\evil.com')             // false
 * isSafeHref('javascript:alert(1)')      // false
 * ```
 */
/** @codexApi {"parent":"pithy.shared.validation.url","name":"isSafeHref","stability":"stable","signature":"(href: unknown) => boolean"} */
export function isSafeHref(href: unknown): boolean {
  if (typeof href !== 'string') return false;
  const value = sanitizeHref(href);
  if (SCHEME_RE.test(value)) return SAFE_SCHEME_RE.test(value);
  const url = resolve(value);
  if (!url) return false;
  // A protocol-relative link counts only when the raw value reaches the same
  // host: stripping a control character can turn `/\n/evil.com` into
  // `//evil.com`, and `//\x00evil.com` into a host the browser never parses.
  if (PROTOCOL_RELATIVE_RE.test(value)) {
    const raw = href.trim();
    return (
      PROTOCOL_RELATIVE_RE.test(raw) &&
      resolve(raw)?.host === url.host &&
      /[^.]/.test(url.hostname)
    );
  }
  // The parser, not the prefix, decides relativeness: browsers read `/\`,
  // `//\` and `///` as an authority, so those reach another host.
  return RELATIVE_RE.test(value) && url.origin === RELATIVE_ORIGIN;
}

function resolve(value: string): URL | null {
  try {
    return new URL(value, RELATIVE_BASE);
  } catch {
    return null;
  }
}
