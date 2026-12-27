# SSR Shared Module

The shared module contains code that works **identically on both server and client**. This enables isomorphic patterns where the same API is used regardless of environment.

## Overview

The shared module consists of:

1. **[head.ts](head.ts)** - Head API for SEO (title, meta tags, Open Graph)
2. **[seo.ts](seo.ts)** - Page metadata, JSON-LD, `sitemap.xml` and `robots.txt`
3. **[types.ts](types.ts)** - Type definitions shared across server/client
4. **[entry-path.ts](entry-path.ts)** - Entry-naming rules for static export sinks
5. **[css-purge.ts](css-purge.ts)** - Static-export CSS purge decisions
6. **[shell-helpers.ts](shell-helpers.ts)** - Outlet injection and route→file paths

Everything here is **Node-free by construction**, so `@pithyjs/ssr/browser` can
re-export it to code running in a real browser.

## CSS Purge Predicates

`css-purge.ts` holds the decisions a static-export CSS purge makes, shared by
`pithy-ssg` and the studio export. Both reach it through
`@pithyjs/ssr/browser`.

| Export | Purpose |
|--------|---------|
| `isSelectorUsed(selectorText, root)` | Whether any element in `root` is targeted. Splits a selector list on **top-level** commas only, so `:is()`/`:not()`/`:where()`/`:has()` arguments stay with their selector. Fails **open**: an unparseable selector is kept. |
| `atRuleName(text)` | The at-rule keyword, lowercased, or `null` for a style rule. |
| `isRecursiveAtRule(name)` | Whether the at-rule's children are style rules to purge recursively (`@media`, `@supports`, `@container`, `@layer {}`, `@scope`). |
| `SelectorMatchRoot` | The one DOM capability a purge needs — narrower than `ParentNode`, so a caller matching several pages at once can implement it. |

Only the **decisions** are shared; finding the rules is each caller's own.
Studio walks a live CSSOM, which is correct in a browser. `pithy-ssg`
brace-matches stylesheet TEXT and emits each kept rule's **original source
slice** (`build/css-purge.ts`), because happy-dom's CSSOM empties `oklch()` and
`color-mix()` declarations and drops `@property` rules outright — a purge that
regenerates CSS from it ships a page that renders unstyled.

The build side also takes each page's resolved `htmlAttrs`/`bodyAttrs` alongside
its HTML: at purge time the page is the injected body **fragment**, so a class
the shell will put on `<body>` (`head({ bodyAttrs: { class: 'dark' } })`) is
otherwise invisible and `.dark .x` is proven unused.

## Head API

The Head API manages document `<head>` content for SEO and social sharing.

### Dual-Mode Operation

The same `head()` function works differently based on environment:

```
┌─────────────────────────────────────────────────────────────┐
│                    head({ title: 'My Page' })               │
└─────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
┌─────────────────────────┐     ┌─────────────────────────┐
│      SERVER (SSR)       │     │     CLIENT (Browser)    │
│                         │     │                         │
│ Collects into SSR       │     │ Directly updates DOM:   │
│ context for later       │     │ document.title = "..."  │
│ HTML generation         │     │ <meta>, canonical link  │
└─────────────────────────┘     └─────────────────────────┘
```

### Public API

| Function | Purpose |
|----------|---------|
| `head(config)` | Set title, meta, links, scripts |
| `renderHead(state)` | Generate `<head>` content as HTML string |
| `renderHtmlAttrs(state)` | Generate `<html>` tag attributes |

### Usage

```typescript
import { head } from '@pithyjs/ssr';

// In any component (server or client)
function ProductPage({ product }) {
  head({
    title: `${product.name} - My Store`,
    meta: [
      { name: 'description', content: product.description },
      { property: 'og:title', content: product.name },
      { property: 'og:image', content: product.imageUrl },
    ],
  });

  return html`<div>Product: ${product.name}</div>`;
}
```

### HeadConfig Structure

```typescript
interface HeadConfig {
  title?: string;
  meta?: MetaTag[];
  link?: LinkTag[];
  script?: ScriptTag[];
  base?: BaseTag;
  htmlAttrs?: Record<string, string>;  // e.g., { lang: 'en' }
  bodyAttrs?: Record<string, string>;  // e.g., { class: 'dark' }
}
```

### Meta Tag Types

```typescript
// Standard meta
{ name: 'description', content: 'Page description' }
{ name: 'viewport', content: 'width=device-width' }

// Open Graph (property instead of name)
{ property: 'og:title', content: 'My Page' }
{ property: 'og:image', content: 'https://...' }

// Twitter Cards
{ property: 'twitter:card', content: 'summary_large_image' }

// HTTP-Equiv
{ httpEquiv: 'refresh', content: '5' }

// Charset
{ charset: 'utf-8' }
```

## SEO Helpers

Pure functions, exported from `@pithyjs/ssr`:

| Function | Purpose |
|----------|---------|
| `seoHead(options)` | A `head()` config with title, description, canonical link, Open Graph and Twitter tags |
| `jsonLd(data)` | A structured-data script for `head({ script: [...] })` |
| `generateSitemap(entries)` | The contents of `sitemap.xml` |
| `robotsTxt(options?)` | The contents of `robots.txt` |

```typescript
import { head, jsonLd, seoHead } from '@pithyjs/ssr';

head(
  seoHead({
    title: 'Docs',
    description: 'How to start.',
    url: 'https://example.com/docs',
    image: 'https://example.com/card.png',
  })
);
head({
  script: [
    jsonLd({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Example',
      url: 'https://example.com/',
    }),
  ],
});
```

- `title`, `description` and `url` are required. `image`, `imageAlt`, `siteName`, `type` and `twitterCard` add a tag only when given, except that an `image` sets `twitter:card` to `summary_large_image`.
- `url` and `image` must be absolute; `seoHead` does not check them.
- `jsonLd` writes `<` as `\u003c`, so text in the data cannot end the script. The browser side of `head()` ignores scripts.

After an export, write the two files next to the pages:

```typescript
import { generateSitemap, robotsTxt } from '@pithyjs/ssr';

generateSitemap([
  'https://example.com/',
  { url: 'https://example.com/docs', lastmod: '2026-01-31' },
]);
robotsTxt({
  sitemap: 'https://example.com/sitemap.xml',
  disallow: ['/admin'],
});
```

`generateSitemap` throws on a URL that is not absolute http(s), and `robotsTxt` on a relative `sitemap` or a value with a line break. Without `disallow`, everything may be crawled.

### One canonical per page

A page has one `<link rel="canonical">`, so the last one wins: a later `head()` call over an earlier one, and the page over the app shell. In the browser `head()` creates or updates the tag, because share actions read it. It does not remove it: a page without a canonical, such as a not-found page, has to remove the previous page's tag itself.

## Key Features

### 1. Automatic Deduplication

Later values override earlier ones based on meta tag key:

```typescript
// Layout component
head({ meta: [{ name: 'description', content: 'Site default' }] });

// Page component (overrides layout)
head({ meta: [{ name: 'description', content: 'Page specific' }] });

// Result: Only ONE <meta name="description"> with "Page specific"
```

Deduplication keys:
- `charset` tags: Always one
- `http-equiv` tags: By `http-equiv` value
- `property` tags: By `property` value (og:, twitter:, fb:)
- `name` tags: By `name` value
- `og:image`: a new image drops the `og:image:*` tags of the one it replaces
- Links: By `rel` and `href`; only one canonical is kept

### 2. XSS Prevention

All content is HTML-escaped before rendering:

```typescript
head({ title: '<script>alert("xss")</script>' });

// Renders safely as:
// <title>&lt;script&gt;alert("xss")&lt;/script&gt;</title>
```

Uses `escapeHtml()` from `@pithyjs/shared` for consistent escaping.

### 3. Context Integration (Server)

On server, head data flows through SSR context:

```typescript
// In server handler
const context = createSSRContext({ url: '/page' });

await runWithSSRContextAsync(context, async () => {
  // Components call head() during render
  await renderComponents();
});

// After render, context.head contains all collected tags
const headHtml = renderHead(context.head);
```

## Rendering Functions

### renderHead(state)

Generates the content for `<head>`:

```typescript
const headHtml = renderHead(context.head);
// Output:
// <title>My Page</title>
// <meta name="description" content="...">
// <meta property="og:title" content="...">
// <link rel="stylesheet" href="/styles.css">
```

### renderHtmlAttrs(state)

Generates attributes for `<html>` tag:

```typescript
head({ htmlAttrs: { lang: 'en', dir: 'ltr' } });

const attrs = renderHtmlAttrs(context.head);
// Output: 'lang="en" dir="ltr"'

// Use in template:
// <html ${attrs}>
```

## Server Integration Example

```typescript
import {
  createSSRContext,
  runWithSSRContextAsync,
  head,
  renderHead,
  renderHtmlAttrs,
} from '@pithyjs/ssr/server';

async function handleRequest(url: string) {
  const context = createSSRContext({ url });

  const appHtml = await runWithSSRContextAsync(context, async () => {
    // Set defaults
    head({
      htmlAttrs: { lang: 'en' },
      meta: [{ charset: 'utf-8' }],
    });

    // Render app (components call head() during render)
    return renderApp();
  });

  // Generate complete HTML
  return `
    <!DOCTYPE html>
    <html ${renderHtmlAttrs(context.head)}>
      <head>
        ${renderHead(context.head)}
      </head>
      <body>
        ${appHtml}
      </body>
    </html>
  `;
}
```

## Implementation Details

### Context Detection

The module lazily binds to SSR context to avoid circular imports:

```typescript
// Server module calls this at import time
setContextGetter(getSSRContext);

// head() then checks: is there a context?
function head(config) {
  const ctx = getContext();
  if (ctx) {
    // Server: collect into context
    mergeHeadConfig(ctx.head, config);
  } else {
    // Client: update DOM directly
    applyToClient(config);
  }
}
```

### Client-Side Updates

On client, `head()` directly manipulates the DOM:

```typescript
// Title - simple assignment
document.title = config.title;

// Meta - find or create
let meta = document.querySelector('meta[name="description"]');
if (!meta) {
  meta = document.createElement('meta');
  meta.name = 'description';
  document.head.appendChild(meta);
}
meta.content = config.meta.content;
```

The canonical link is created or updated the same way. Other links and all scripts are ignored on the client - bundlers handle those.

## Types Reference

See [types.ts](types.ts) for complete type definitions:

- `HeadConfig` - Input configuration
- `HeadState` - Collected state
- `MetaTag`, `LinkTag`, `ScriptTag`, `BaseTag` - Tag types
- `CrossOrigin`, `FetchPriority`, `ReferrerPolicy` - Attribute unions

## See Also

- [Server Runtime](../server/README.md) - SSR context management
- [Client Hydration](../client/README.md) - Client-side hydration
- [SSG Build Pipeline](../build/README.md) - Static Site Generation
- [Implementation Plan](../../../../docs/ssr/implementation-plan.md) - Full SSR roadmap
