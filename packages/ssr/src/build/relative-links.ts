/** @codex { "id": "pithy.ssr.build.relative-links", "title": "SSG Relative Link Rewriter", "category": "runtime" } */

/**
 * Convert absolute links in HTML to relative paths.
 *
 * Makes SSG output portable — works from file:// (double-click) and
 * any static hosting root without requiring server-side URL rewriting.
 *
 * From /ui-kit/for/index.html:
 *   href="/about"            → href="../../about/index.html"
 *   src="/assets/client.js"  → src="../../assets/client.js"
 *   href="/assets/style.css" → href="../../assets/style.css"
 *   href="/ui-kit/for#api"   → href="#api"  (same page; not when the HTML has a <base>)
 */

export interface MakeLinksRelativeOptions {
  /**
   * When true, only rewrite asset URLs (with file extensions like .css, .js)
   * and leave route-like URLs (/about, /dashboard) absolute.
   * Use this in hydrate mode where the client router needs absolute paths.
   */
  assetsOnly?: boolean;
}

/**
 * Convert all absolute href="/..." and src="/..." to relative paths.
 *
 * @param html - Full HTML string
 * @param currentPath - The route path this HTML was rendered for (e.g., '/ui-kit/for')
 * @param options - Options for link rewriting
 * @returns HTML with relative links
 */
/** @codexApi {"parent":"pithy.ssr.build.relative-links","name":"makeLinksRelative","stability":"stable","signature":"(html: string, currentPath: string, options?: MakeLinksRelativeOptions) => string"} */
export function makeLinksRelative(
  html: string,
  currentPath: string,
  options?: MakeLinksRelativeOptions
): string {
  const assetsOnly = options?.assetsOnly ?? false;
  const depth = currentPath.split('/').filter(Boolean).length;
  const prefix = depth > 0 ? '../'.repeat(depth) : '';
  const self = currentPath.replace(/^\/+|\/+$/g, '');
  // A bare fragment resolves against <base>, which pass 1 moves to the root.
  const keepSamePageFragment = !/<base[\s>]/i.test(html);

  // Pass 1: Rewrite <base> tags separately — they define directory URLs,
  // never append /index.html. Dedicated pass avoids fragile lookbehind.
  // In assetsOnly mode, skip <base> rewriting entirely — the client
  // router relies on <base href="/"> for absolute route matching.
  let result = assetsOnly
    ? html
    : html.replace(
        /(<base\s[^>]*?)href=(["'])\/([^"']*?)\2/gi,
        (_match, before: string, quote: string, rawPath: string) => {
          // Skip protocol-relative URLs (//cdn.example.com/)
          if (rawPath.startsWith('/')) return _match;

          const target = rawPath.replace(/\/$/, '');
          if (!target) return `${before}href=${quote}${prefix || './'}${quote}`;
          return `${before}href=${quote}${prefix}${target}/${quote}`;
        }
      );

  // Pass 2: Rewrite remaining href="/..." (supports double and single quotes)
  // For file-like paths (with extension): always rewrite
  // For route-like paths: append /index.html (unless assetsOnly)
  // Preserves query strings and hash fragments
  result = result.replace(
    /href=(["'])\/([^"']*?)\1/g,
    (_match, quote: string, rawPath: string) => {
      // Skip protocol-relative URLs (//cdn.example.com/...)
      if (rawPath.startsWith('/')) return _match;

      // Split off query and hash
      const [pathPart, ...rest] = rawPath.split(/([?#])/);
      const suffix = rest.join(''); // preserves ?query#hash
      const target = pathPart.replace(/\/$/, '');

      // If path has a file extension (e.g. .css, .js, .png), it's an asset — always rewrite
      if (target && /\.\w+$/.test(target)) {
        return `href=${quote}${prefix}${target}${suffix}${quote}`;
      }

      // In assetsOnly mode, skip route-like paths (no extension) so the
      // client router can still match them by their absolute pattern
      if (assetsOnly) return _match;

      if (keepSamePageFragment && target === self && suffix.startsWith('#')) {
        return `href=${quote}${suffix}${quote}`;
      }

      if (!target) {
        return `href=${quote}${prefix}index.html${suffix}${quote}`;
      }

      return `href=${quote}${prefix}${target}/index.html${suffix}${quote}`;
    }
  );

  // Pass 3: Rewrite src="/..." (supports double and single quotes)
  // Same asset-vs-route logic as href: only rewrite assets in assetsOnly mode
  result = result.replace(
    /src=(["'])\/([^"']*?)\1/g,
    (_match, quote: string, rawPath: string) => {
      if (rawPath.startsWith('/')) return _match;

      // Split off query and hash (same as href logic)
      const [pathPart, ...rest] = rawPath.split(/([?#])/);
      const suffix = rest.join('');

      // If path has a file extension, it's an asset — always rewrite
      if (pathPart && /\.\w+$/.test(pathPart)) {
        return `src=${quote}${prefix}${pathPart}${suffix}${quote}`;
      }

      // In assetsOnly mode, skip route-like src (e.g. <iframe src="/about">)
      if (assetsOnly) return _match;

      // Route-like src: append /index.html (same as href) for file:// portability
      const target = pathPart.replace(/\/$/, '');
      if (!target) {
        return `src=${quote}${prefix}index.html${suffix}${quote}`;
      }
      return `src=${quote}${prefix}${target}/index.html${suffix}${quote}`;
    }
  );

  return result;
}
