/** @codex
{
  "id": "pithy.ssr.server.html-shell",
  "title": "HTML Shell Generator",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - HTML Shell Generator
 *
 * Generates complete HTML documents from SSR output.
 * Combines rendered HTML, head state, serialized state, scripts, and styles
 * into a valid HTML5 document ready for browser delivery.
 */

import {
  STATE_VAR_NAME,
  DEFAULT_APP_ID,
  type ShellOptions,
  type HeadState,
  type PreloadHint,
} from '../shared/types.js';
import {
  isOnlyCanonical,
  keepLastCanonical,
  renderHead,
  renderHtmlAttrs,
} from '../shared/head.js';
import { escapeHtml } from '@pithyjs/shared';
import { isDev } from './utils.js';

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Render attributes object to HTML attribute string
 */
function renderAttrs(attrs: Record<string, string>): string {
  return Object.entries(attrs)
    .map(([key, value]) => `${escapeHtml(key)}="${escapeHtml(value)}"`)
    .join(' ');
}

/**
 * Render a preload link tag
 */
function renderPreloadTag(preload: PreloadHint): string {
  const attrs: string[] = ['rel="preload"'];
  attrs.push(`href="${escapeHtml(preload.href)}"`);
  attrs.push(`as="${escapeHtml(preload.as)}"`);

  if (preload.type) {
    attrs.push(`type="${escapeHtml(preload.type)}"`);
  }
  if (preload.crossorigin) {
    attrs.push(`crossorigin="${escapeHtml(preload.crossorigin)}"`);
  }

  return `<link ${attrs.join(' ')}>`;
}

/**
 * Render a stylesheet link tag
 */
function renderStylesheetTag(href: string): string {
  return `<link rel="stylesheet" href="${escapeHtml(href)}">`;
}

/**
 * Render a module script tag
 */
function renderScriptTag(src: string): string {
  return `<script type="module" src="${escapeHtml(src)}"></script>`;
}

/**
 * Serialize state to JSON and escape for embedding in HTML
 *
 * Escapes:
 * - </script to prevent XSS attacks where state contains malicious closing script tags
 * - U+2028 (Line Separator) and U+2029 (Paragraph Separator) which are valid in JSON
 *   but act as line terminators in JavaScript, causing syntax errors in inline scripts
 *
 * Handles circular references gracefully by replacing them with null to prevent
 * crashes during SSR. A warning is logged in development mode when this occurs.
 */
function serializeState(state: unknown): string {
  let json: string;
  let hadCycle = false;

  try {
    // First, try plain JSON serialization. This correctly handles repeated
    // (non-circular) references but will throw on true cycles.
    json = JSON.stringify(state);
  } catch {
    // Fallback: break circular references by replacing them with null.
    // NOTE: This simple approach may also null repeated (non-circular) references
    // if they appear alongside true cycles. A more sophisticated ancestry-based
    // approach could preserve repeated refs, but adds complexity for a rare case.
    hadCycle = true;
    const seen = new WeakSet<object>();

    json = JSON.stringify(state, (_key, value) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) {
          return null;
        }
        seen.add(value);
      }
      return value;
    });
  }

  if (hadCycle && isDev()) {
    console.warn(
      '[SSR] Circular reference detected in state serialization. ' +
        'The circular value has been replaced with null. ' +
        'Consider restructuring your loader data to avoid circular references.'
    );
  }

  return json
    .replace(/<\/script/gi, '<\\/script')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Escape CSS content for safe embedding in <style> tags
 *
 * Escapes </style to prevent XSS attacks where CSS contains
 * malicious closing style tags that could break out and inject scripts.
 */
function escapeCssContent(css: string): string {
  // Escape </style to prevent breaking out of the style tag
  return css.replace(/<\/style/gi, '<\\/style');
}

/**
 * Split head state into what only describes the page and the rest.
 *
 * Link previews read the start of a page, so the first part goes before the
 * inline CSS. The rest stays after it: `<base>` and an `http-equiv` policy
 * would change how the stylesheets load, and links and scripts have an order.
 */
function splitHead(head: HeadState): [HeadState, HeadState] {
  const describes = head.meta.filter(m => !m.charset && !m.httpEquiv);
  // Head state that no `head()` call merged can still have several.
  const links = keepLastCanonical(head.link);
  return [
    {
      ...head,
      base: undefined,
      meta: describes,
      link: links.filter(isOnlyCanonical),
      script: [],
    },
    {
      ...head,
      title: '',
      meta: head.meta.filter(m => !describes.includes(m)),
      link: links.filter(link => !isOnlyCanonical(link)),
    },
  ];
}

/** Render head state, indenting each line for consistent formatting. */
function renderIndentedHead(head: HeadState): string {
  return renderHead(head)
    .split('\n')
    .map(line => (line.trim() ? '  ' + line : line))
    .join('\n');
}

// =============================================================================
// Main Implementation
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.html-shell","name":"htmlShell","stability":"stable","signature":"(options: ShellOptions) => string"} */
/**
 * Generate complete HTML document
 *
 * Creates a valid HTML5 document by combining:
 * - DOCTYPE declaration
 * - HTML element with lang attribute
 * - Head section with meta tags, stylesheets, preloads, and critical CSS
 * - Body section with rendered content, state, and scripts
 *
 * @param options - Shell generation options
 * @returns Complete HTML document string
 *
 * @example
 * ```ts
 * const html = htmlShell({
 *   html: result.html,
 *   head: result.head,
 *   state: result.state,
 *   scripts: ['/entry-client.js'],
 *   styles: ['/styles.css'],
 * });
 * ```
 */
export function htmlShell(options: ShellOptions): string {
  const {
    html,
    head,
    state,
    scripts = [],
    styles = [],
    lang,
    bodyAttrs = {},
    appId = DEFAULT_APP_ID,
    criticalCss,
    preloads = [],
  } = options;

  // Build HTML attributes
  // Priority: direct lang option > head.htmlAttrs.lang > default 'en'
  const htmlAttrs = { ...head.htmlAttrs };
  if (lang) {
    htmlAttrs.lang = lang;
  } else if (!htmlAttrs.lang) {
    htmlAttrs.lang = 'en';
  }
  const htmlAttrsStr = renderHtmlAttrs({ ...head, htmlAttrs });

  // Build body attributes (merge head.bodyAttrs with options.bodyAttrs)
  const mergedBodyAttrs = { ...head.bodyAttrs, ...bodyAttrs };
  const bodyAttrsStr =
    Object.keys(mergedBodyAttrs).length > 0
      ? ' ' + renderAttrs(mergedBodyAttrs)
      : '';

  // Build head content
  const headParts: string[] = [];

  // Essential meta tags first
  headParts.push('  <meta charset="UTF-8">');
  headParts.push(
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">'
  );

  // Preload hints (early in head for faster resource discovery)
  for (const preload of preloads) {
    headParts.push('  ' + renderPreloadTag(preload));
  }

  const [description, otherHead] = splitHead(head);
  const descriptionHtml = renderIndentedHead(description);
  if (descriptionHtml) headParts.push(descriptionHtml);

  // Stylesheets
  for (const style of styles) {
    headParts.push('  ' + renderStylesheetTag(style));
  }

  // Critical CSS (inline) - escaped to prevent XSS via </style> injection
  if (criticalCss) {
    headParts.push(`  <style>${escapeCssContent(criticalCss)}</style>`);
  }

  const otherHeadHtml = renderIndentedHead(otherHead);
  if (otherHeadHtml) headParts.push(otherHeadHtml);

  // Build body content
  const bodyParts: string[] = [];

  // App container with rendered HTML
  bodyParts.push(`  <div id="${escapeHtml(appId)}">${html}</div>`);

  // State serialization script (omitted in static/no-JS mode when state is undefined)
  if (state !== undefined) {
    const stateScript = serializeState(state);
    bodyParts.push(
      `  <script>window.${STATE_VAR_NAME} = ${stateScript};</script>`
    );
  }

  // Entry scripts (after state so they can access it)
  for (const script of scripts) {
    bodyParts.push('  ' + renderScriptTag(script));
  }

  // Assemble final HTML document
  return `<!DOCTYPE html>
<html ${htmlAttrsStr}>
<head>
${headParts.join('\n')}
</head>
<body${bodyAttrsStr}>
${bodyParts.join('\n')}
</body>
</html>`;
}
