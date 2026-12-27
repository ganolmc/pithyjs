/** @codex { "id": "pithy.ssr.shared.seo", "title": "SEO Helpers", "category": "feature", "risk": "medium" } */

import { escapeHtml } from '@pithyjs/shared';
import type { HeadConfig, MetaTag, ScriptTag } from './types.js';

/** What {@link seoHead} describes a page with. */
/** @codexApi {"parent":"pithy.ssr.shared.seo","name":"SeoOptions","stability":"experimental","signature":"interface SeoOptions { title: string; description: string; url: string; image?: string; imageAlt?: string; siteName?: string; type?: string; twitterCard?: 'summary' | 'summary_large_image' | 'app' | 'player' }"} */
export interface SeoOptions {
  title: string;
  description: string;
  /** Absolute URL of the page: its canonical and `og:url`. */
  url: string;
  /** Absolute URL of the preview image. */
  image?: string;
  /** Text alternative of `image`; ignored without one. */
  imageAlt?: string;
  siteName?: string;
  /** Open Graph type, such as `website` or `article`. */
  type?: string;
  /** Defaults to `summary_large_image` when there is an `image`. */
  twitterCard?: 'summary' | 'summary_large_image' | 'app' | 'player';
}

/** @codexApi {"parent":"pithy.ssr.shared.seo","name":"seoHead","stability":"experimental","signature":"(options: SeoOptions) => HeadConfig"} */
/**
 * Build the `head()` config that describes a page to search engines and link
 * previews: title, description, canonical link, Open Graph and Twitter tags.
 *
 * @param options - The page; a tag whose option is missing is not written.
 * @returns A config to pass to `head()`.
 *
 * @example
 * ```ts
 * head(
 *   seoHead({
 *     title: 'Docs',
 *     description: 'How to start.',
 *     url: 'https://example.com/docs',
 *   })
 * );
 * ```
 */
export function seoHead(options: SeoOptions): HeadConfig {
  const { title, description, url, image, imageAlt, siteName, type } = options;
  const twitterCard =
    options.twitterCard ?? (image ? 'summary_large_image' : undefined);

  const meta: MetaTag[] = [
    { name: 'description', content: description },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: url },
  ];
  if (type) meta.push({ property: 'og:type', content: type });
  if (siteName) meta.push({ property: 'og:site_name', content: siteName });
  if (image) {
    meta.push({ property: 'og:image', content: image });
    if (imageAlt) meta.push({ property: 'og:image:alt', content: imageAlt });
  }
  if (twitterCard) meta.push({ name: 'twitter:card', content: twitterCard });

  return { title, meta, link: [{ rel: 'canonical', href: url }] };
}

/** @codexApi {"parent":"pithy.ssr.shared.seo","name":"jsonLd","stability":"experimental","signature":"(data: object) => ScriptTag"} */
/**
 * Build a structured-data script for `head({ script: [...] })`. The browser
 * side of `head()` ignores scripts, so it reaches server-rendered pages only.
 *
 * @param data - A JSON-LD object, `@context` included.
 * @returns The script tag. No text in `data` can end the script early or look
 *   like a link to the static export, which makes links relative.
 */
export function jsonLd(data: object): ScriptTag {
  return {
    type: 'application/ld+json',
    content: JSON.stringify(data)
      .replace(/</g, '\\u003c')
      .replace(/'/g, '\\u0027'),
  };
}

function absoluteUrl(value: string, what: string): string {
  // The pattern first: `new URL` also accepts `https:docs`, and reads
  // `https:///docs` as the host `docs`.
  if (/^https?:\/\/[^\s/\\?#]/i.test(value) && URL.canParse(value)) {
    return new URL(value).href;
  }
  throw new Error(
    `${what} needs an absolute http(s) URL, got ${JSON.stringify(value)}`
  );
}

/** One page of a sitemap. */
/** @codexApi {"parent":"pithy.ssr.shared.seo","name":"SitemapEntry","stability":"experimental","signature":"interface SitemapEntry { url: string; lastmod?: string }"} */
export interface SitemapEntry {
  /** Absolute http(s) URL. */
  url: string;
  /** When the page last changed, as `YYYY-MM-DD` or a full ISO 8601 date. */
  lastmod?: string;
}

/** @codexApi {"parent":"pithy.ssr.shared.seo","name":"generateSitemap","stability":"experimental","signature":"(entries: (string | SitemapEntry)[]) => string"} */
/**
 * Build the contents of a `sitemap.xml`.
 *
 * @param entries - The pages, as absolute URLs or {@link SitemapEntry} objects.
 * @returns The XML, URLs percent-encoded and escaped.
 * @throws When a URL is not an absolute http(s) URL; the message names it.
 */
export function generateSitemap(entries: (string | SitemapEntry)[]): string {
  const urls = entries.map(entry => {
    const { url, lastmod } = typeof entry === 'string' ? { url: entry } : entry;
    const loc = escapeHtml(absoluteUrl(url, 'A sitemap'));
    const date = lastmod ? `<lastmod>${escapeHtml(lastmod)}</lastmod>` : '';
    return `  <url><loc>${loc}</loc>${date}</url>\n`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('')}</urlset>
`;
}

/** What {@link robotsTxt} writes. */
/** @codexApi {"parent":"pithy.ssr.shared.seo","name":"RobotsOptions","stability":"experimental","signature":"interface RobotsOptions { sitemap?: string; disallow?: string[] }"} */
export interface RobotsOptions {
  /** Absolute URL of the sitemap. */
  sitemap?: string;
  /** Path prefixes crawlers should not fetch. */
  disallow?: string[];
}

/** @codexApi {"parent":"pithy.ssr.shared.seo","name":"robotsTxt","stability":"experimental","signature":"(options?: RobotsOptions) => string"} */
/**
 * Build the contents of a `robots.txt` that applies to every crawler.
 *
 * @param options - Without `disallow`, everything may be crawled.
 * @returns The file's text.
 * @throws When a value has a line break, or `sitemap` is not an absolute URL.
 */
export function robotsTxt(options: RobotsOptions = {}): string {
  const { sitemap, disallow = [] } = options;
  for (const value of [...disallow, sitemap ?? '']) {
    if (/[\r\n]/.test(value)) {
      throw new Error(
        `robots.txt value has a line break: ${JSON.stringify(value)}`
      );
    }
  }
  const rules = disallow.length
    ? disallow.map(path => `Disallow: ${path}\n`).join('')
    : 'Disallow:\n';
  const footer =
    sitemap !== undefined
      ? `\nSitemap: ${absoluteUrl(sitemap, 'robots.txt')}\n`
      : '';
  return `User-agent: *\n${rules}${footer}`;
}
