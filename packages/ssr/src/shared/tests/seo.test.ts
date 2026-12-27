import { describe, expect, it } from 'vitest';
import { makeLinksRelative } from '../../build/relative-links.js';
import { htmlShell } from '../../server/html-shell.js';
import { mergeHead } from '../shell-helpers.js';
import { renderHead } from '../head.js';
import { generateSitemap, jsonLd, robotsTxt, seoHead } from '../seo.js';

const PAGE = {
  title: 'Docs',
  description: 'How to start.',
  url: 'https://example.com/docs',
};

describe('seoHead()', () => {
  // @codex:example pithy.ssr.shared.seo
  it('describes a page to search engines and link previews', () => {
    expect(seoHead(PAGE)).toEqual({
      title: 'Docs',
      meta: [
        { name: 'description', content: 'How to start.' },
        { property: 'og:title', content: 'Docs' },
        { property: 'og:description', content: 'How to start.' },
        { property: 'og:url', content: 'https://example.com/docs' },
      ],
      link: [{ rel: 'canonical', href: 'https://example.com/docs' }],
    });
  });

  it('adds the optional tags it is given', () => {
    const { meta } = seoHead({
      ...PAGE,
      image: 'https://example.com/card.png',
      imageAlt: 'The logo',
      siteName: 'Example',
      type: 'article',
    });
    expect(meta?.slice(4)).toEqual([
      { property: 'og:type', content: 'article' },
      { property: 'og:site_name', content: 'Example' },
      { property: 'og:image', content: 'https://example.com/card.png' },
      { property: 'og:image:alt', content: 'The logo' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ]);
  });

  it('uses the given Twitter card, with or without an image', () => {
    const card = { name: 'twitter:card', content: 'summary' };
    const image = 'https://example.com/card.png';
    expect(seoHead({ ...PAGE, twitterCard: 'summary' }).meta).toContainEqual(
      card
    );
    const { meta } = seoHead({ ...PAGE, image, twitterCard: 'summary' });
    expect(meta?.filter(m => m.name === 'twitter:card')).toEqual([card]);
  });

  it('leaves out an image description that has no image', () => {
    const { meta } = seoHead({ ...PAGE, imageAlt: 'The logo' });
    expect(meta).toHaveLength(4);
  });
});

describe('jsonLd()', () => {
  const render = (data: object) =>
    renderHead(mergeHead({}, { script: [jsonLd(data)] }));

  it('returns a JSON-LD script', () => {
    expect(jsonLd({ '@type': 'WebSite' })).toEqual({
      type: 'application/ld+json',
      content: '{"@type":"WebSite"}',
    });
  });

  it.each(['</script><script>alert(1)</script>', '<!--<script>', '</SCRIPT >'])(
    'keeps %s inside the script, and intact',
    name => {
      const html = render({ name });
      const body = /^<script [^>]*>(.*)<\/script>$/s.exec(html)?.[1] ?? '';
      expect(body).not.toContain('<');
      expect(JSON.parse(body)).toEqual({ name });
    }
  );
});

describe('jsonLd() in an exported page', () => {
  it.each([false, true])('is not rewritten as links (hydrate: %s)', hydrate => {
    const data = {
      articleBody: `<a href='/docs'>Docs</a> <a href="/api">API</a>`,
      image: `<img src='/hero.png'>`,
    };
    const head = mergeHead({}, { script: [jsonLd(data)] });
    const html = makeLinksRelative(
      htmlShell({ html: '<a href="/x.css">x</a>', head }),
      '/guide',
      { assetsOnly: hydrate }
    );
    expect(html).toContain('href="../x.css"');
    const body = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(
      html
    );
    expect(JSON.parse(body?.[1] ?? '')).toEqual(data);
  });
});

describe('generateSitemap()', () => {
  it('lists strings and entries, with lastmod only when given', () => {
    expect(
      generateSitemap([
        'https://example.com/',
        { url: 'https://example.com/docs', lastmod: '2026-01-31' },
      ])
    ).toBe(
      `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/docs</loc><lastmod>2026-01-31</lastmod></url>
</urlset>
`
    );
  });

  it('escapes XML and percent-encodes the URL', () => {
    const xml = generateSitemap([
      { url: "https://example.com/é?a=1&b='<", lastmod: '<&' },
    ]);
    expect(xml).toContain(
      '<loc>https://example.com/%C3%A9?a=1&amp;b=%27%3C</loc>'
    );
    expect(xml).toContain('<lastmod>&lt;&amp;</lastmod>');
  });

  it('is an empty urlset for no entries', () => {
    expect(generateSitemap([])).not.toContain('<url>');
  });

  it.each([
    '/docs',
    'example.com/docs',
    '//example.com/docs',
    'https:docs',
    'ftp://example.com/',
    'https://',
    'https:///docs',
    'https://\\\\docs',
    'https://\t/docs',
    '',
  ])('rejects %j, naming it', url => {
    expect(() => generateSitemap(['https://example.com/', url])).toThrow(
      JSON.stringify(url)
    );
    expect(() => generateSitemap([{ url }])).toThrow(JSON.stringify(url));
  });
});

describe('robotsTxt()', () => {
  it('allows everything by default', () => {
    expect(robotsTxt()).toBe('User-agent: *\nDisallow:\n');
    expect(robotsTxt({ disallow: [] })).toBe(robotsTxt());
  });

  it('writes the disallowed paths and the sitemap', () => {
    expect(
      robotsTxt({
        disallow: ['/admin', '/tmp/'],
        sitemap: 'https://example.com/sitemap.xml',
      })
    ).toBe(
      'User-agent: *\nDisallow: /admin\nDisallow: /tmp/\n\nSitemap: https://example.com/sitemap.xml\n'
    );
  });

  it.each(['\n', '\r', '\r\n'])('rejects a value with %j in it', br => {
    expect(() =>
      robotsTxt({ disallow: ['/ok', `/a${br}Allow: /secret`] })
    ).toThrow(/line break/);
    expect(() =>
      robotsTxt({ sitemap: `https://example.com/${br}Disallow: /` })
    ).toThrow(/line break/);
  });

  it('rejects a sitemap that is not an absolute URL', () => {
    expect(() => robotsTxt({ sitemap: '/sitemap.xml' })).toThrow(
      '"/sitemap.xml"'
    );
  });

  it.each(['', 'https:///sitemap.xml'])('rejects the sitemap %j', sitemap => {
    expect(() => robotsTxt({ sitemap })).toThrow(JSON.stringify(sitemap));
  });
});
