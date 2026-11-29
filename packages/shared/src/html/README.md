# HTML Utilities

String-based HTML escaping utilities for XSS prevention. These work in **any JavaScript environment** (Node.js, browser, edge runtimes).

## Why String-Based?

The browser has a native way to escape HTML:

```typescript
// Browser-only approach (used in @pithyjs/core)
const div = document.createElement('div');
div.textContent = untrustedInput;
const escaped = div.innerHTML;
```

But this requires a DOM, which doesn't exist on:
- Node.js servers
- Edge runtimes (Cloudflare Workers, etc.)
- Build-time SSG

This module provides environment-agnostic escaping via string replacement.

## API

### escapeHtml(str)

Escapes HTML special characters:

```typescript
import { escapeHtml } from '@pithyjs/shared';

escapeHtml('<script>alert("xss")</script>');
// '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'

escapeHtml("Tom & Jerry's \"Adventures\"");
// 'Tom &amp; Jerry&#x27;s &quot;Adventures&quot;'
```

**Characters escaped:**

| Character | Escaped As |
|-----------|------------|
| `&` | `&amp;` |
| `<` | `&lt;` |
| `>` | `&gt;` |
| `"` | `&quot;` |
| `'` | `&#x27;` |

## Usage in SSR

The `@pithyjs/ssr` package uses this for:

```typescript
// Title tags
`<title>${escapeHtml(title)}</title>`

// Meta content
`<meta name="description" content="${escapeHtml(description)}">`

// Any user-provided content
`<div>${escapeHtml(userInput)}</div>`
```

## When to Use

**Use escapeHtml when:**
- Inserting untrusted content into HTML
- Generating HTML strings on server
- Building HTML in SSR/SSG

**Don't use escapeHtml when:**
- Setting `textContent` (browser handles escaping)
- Using DOM APIs like `createElement`
- Content is already trusted/escaped

## Implementation

```typescript
export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')   // Must be first!
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}
```

Note: `&` must be replaced first, otherwise we'd double-escape.

## See Also

- [@pithyjs/ssr Head API](../../../ssr/src/shared/README.md) - Uses escapeHtml for SEO tags
