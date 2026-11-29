/** @codex
{
  "id": "pithy.vite-plugin-icons.optimize",
  "title": "SVG Optimization for Icon Sprites",
  "category": "plugin",
  "description": "Optimizes SVG icons by stripping metadata, enforcing currentColor, and generating sprite sheets.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "iconsPlugin.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

/**
 * Lightweight SVG optimization for icon sprites.
 *
 * Strips unnecessary metadata, enforces `currentColor` for theme integration,
 * and extracts the viewBox for sprite symbol generation.
 *
 * Intentionally avoids a full SVGO dependency — covers the 80% case
 * (icon SVGs from standard icon sets) with simple regex transforms.
 *
 * Known limitations of the regex approach:
 * - CDATA sections are not handled (rare in icon SVGs)
 * - Multi-line attributes may not be matched correctly
 * - Nested `<svg>` elements are not supported
 * For complex SVGs, pre-process with SVGO before adding to the icons directory.
 */

// ---------------------------------------------------------------------------
// Metadata stripping
// ---------------------------------------------------------------------------

/**
 * Elements to remove entirely (open tag → close tag, or self-closing).
 *
 * Note: `<defs>` and `<style>` are intentionally preserved — they can contain
 * gradients, clip paths, masks, or class-based styling referenced by the icon's
 * child elements. Stripping them would silently break those icons.
 * `<script>` is stripped for security reasons.
 *
 * Limitation: the `[\s\S]*?` non-greedy match can over-match if the same tag
 * name appears nested. This is acceptable for `metadata`, `title`, `desc`, and
 * `script` which are never nested in valid icon SVGs. For complex SVGs,
 * pre-process with SVGO before adding to the icons directory.
 */
const STRIP_ELEMENTS =
  /<(?:metadata|title|desc|script)\b[^>]*>[\s\S]*?<\/(?:metadata|title|desc|script)>|<(?:metadata|title|desc|script)\b[^>]*\/>/gi;

/**
 * Attributes to remove from all elements.
 *
 * Note: `id` is intentionally preserved — internal IDs are needed for
 * `url(#id)` references (gradients, clip paths, masks). The sprite `<symbol>`
 * gets its own ID from the filename, not from SVG-internal IDs.
 */
const STRIP_ATTRS =
  /\s(?:xmlns:(?:xlink|svg|dc|cc|rdf|sodipodi|inkscape)|data-name|inkscape:[a-z-]+|sodipodi:[a-z-]+)=(?:"[^"]*"|'[^']*')/gi;

/**
 * Inline event handler attributes (e.g. `onload`, `onclick`, `onerror`).
 * Stripped as defense-in-depth against XSS when adding third-party SVGs.
 * While `<use>` references don't execute scripts in modern browsers,
 * removing these attributes avoids any risk if the SVG is used differently.
 */
const STRIP_EVENT_HANDLERS = /\s+on[a-z]+=(?:"[^"]*"|'[^']*')/gi;

/**
 * `href` and `xlink:href` attributes with `javascript:` protocol.
 * Stripped to prevent script execution via link navigation.
 */
const STRIP_JS_HREF =
  /\s+(?:xlink:)?href=(?:"javascript:[^"]*"|'javascript:[^']*')/gi;

/** XML comments */
const STRIP_COMMENTS = /<!--[\s\S]*?-->/g;

/** XML processing instructions */
const STRIP_PI = /<\?xml[^?]*\?>/gi;

/** DOCTYPE declarations */
const STRIP_DOCTYPE = /<!DOCTYPE[^>]*>/gi;

// ---------------------------------------------------------------------------
// currentColor enforcement
// ---------------------------------------------------------------------------

/**
 * Replace hardcoded fill/stroke colors with `currentColor`.
 *
 * Preserves `fill="none"` and `stroke="none"` since those are structural
 * (e.g. a circle with fill="none" is an outlined circle, not a filled one).
 *
 * Skips content inside `<defs>` blocks to preserve gradients, patterns,
 * clip paths, and masks that use explicit colors.
 */
const FILL_REPLACE =
  /\bfill=(?:"(?!none")(?!url\()[^"]*"|'(?!none')(?!url\()[^']*')/gi;
const STROKE_REPLACE =
  /\bstroke=(?:"(?!none")(?!url\()[^"]*"|'(?!none')(?!url\()[^']*')/gi;
const DEFS_BLOCK_RE = /<defs\b[^>]*>[\s\S]*?<\/defs>/gi;

function enforceCurrentColor(svg: string): string {
  // Extract <defs> blocks and replace with placeholders to protect them
  const defsBlocks: string[] = [];
  const withoutDefs = svg.replace(DEFS_BLOCK_RE, match => {
    defsBlocks.push(match);
    return `__PITHY_DEFS_${defsBlocks.length - 1}__`;
  });

  // Apply currentColor replacement on non-defs content
  let result = withoutDefs
    .replace(FILL_REPLACE, 'fill="currentColor"')
    .replace(STROKE_REPLACE, 'stroke="currentColor"');

  // Restore <defs> blocks unchanged
  for (let i = 0; i < defsBlocks.length; i++) {
    result = result.replace(`__PITHY_DEFS_${i}__`, defsBlocks[i]);
  }

  return result;
}

// ---------------------------------------------------------------------------
// viewBox extraction
// ---------------------------------------------------------------------------

const VIEWBOX_RE = /viewBox=(?:"([^"]*)"|'([^']*)')/i;

/** Validates that a viewBox value contains only safe numeric characters. */
const SAFE_VIEWBOX_RE = /^[\d.\s,-]+$/;

/** Extract viewBox from an SVG string. Falls back to "0 0 24 24". */
/** @codexApi {"parent":"pithy.vite-plugin-icons.optimize","name":"extractViewBox","stability":"stable","signature":"(svg: string) => string"} */
export function extractViewBox(svg: string): string {
  const match = VIEWBOX_RE.exec(svg);
  const raw = match?.[1] ?? match?.[2] ?? '0 0 24 24';
  // Validate viewBox contains only numeric/space/dot/comma/dash — prevent attribute breakout
  if (!SAFE_VIEWBOX_RE.test(raw)) {
    console.warn(
      `[pithy:icons] Invalid viewBox value "${raw}" — using fallback "0 0 24 24"`
    );
    return '0 0 24 24';
  }
  return raw;
}

// ---------------------------------------------------------------------------
// SVG inner content extraction + root attribute extraction
// ---------------------------------------------------------------------------

const SVG_OPEN_RE = /<svg\b([^>]*)>/i;
const SVG_CLOSE_RE = /<\/svg>\s*$/i;

/** Extract the inner content of an SVG (everything between <svg> and </svg>) */
/** @codexApi {"parent":"pithy.vite-plugin-icons.optimize","name":"extractSvgInner","stability":"stable","signature":"(svg: string) => string"} */
export function extractSvgInner(svg: string): string {
  return svg
    .replace(/<svg\b[^>]*>/i, '')
    .replace(SVG_CLOSE_RE, '')
    .trim();
}

/**
 * Presentational attributes that should be carried from the root `<svg>`
 * onto the `<symbol>` element so child elements inherit them correctly.
 *
 * Without this, stroke-based icons (Feather, Heroicons) lose their
 * `fill="none" stroke="currentColor"` from the root and render as filled.
 */
const PRESENTATIONAL_ATTRS = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
];

/** Pre-built regex map for presentational attribute extraction */
const ATTR_RE_MAP = new Map<string, RegExp>(
  PRESENTATIONAL_ATTRS.map(name => [
    name,
    new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`, 'i'),
  ])
);

/** Extract presentational attributes from the root <svg> tag. */
/** @codexApi {"parent":"pithy.vite-plugin-icons.optimize","name":"extractRootAttrs","stability":"stable","signature":"(svg: string) => string"} */
export function extractRootAttrs(svg: string): string {
  const match = SVG_OPEN_RE.exec(svg);
  if (!match) return '';

  const openTag = match[1];
  const attrs: string[] = [];

  for (const name of PRESENTATIONAL_ATTRS) {
    const attrMatch = ATTR_RE_MAP.get(name)!.exec(openTag);
    if (attrMatch) {
      const val = (attrMatch[1] ?? attrMatch[2])!;
      // Validate attribute value — skip if it contains suspicious content
      if (SAFE_ATTR_VALUE_RE.test(val)) {
        attrs.push(`${name}="${val}"`);
      } else {
        attrs.push(`${name}="${escapeXmlAttr(val)}"`);
      }
    }
  }

  return attrs.join(' ');
}

// ---------------------------------------------------------------------------
// XML escaping
// ---------------------------------------------------------------------------

/** Escape a string for safe use inside an XML attribute value (double-quoted). */
function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Validate that a value is safe for use as an XML/SVG attribute (no injection). */
const SAFE_ATTR_VALUE_RE = /^[a-zA-Z0-9.:\-_#(),\s/]+$/;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface OptimizedIcon {
  /** Symbol ID for the sprite */
  id: string;
  /** viewBox attribute value */
  viewBox: string;
  /** Cleaned SVG inner content (for <symbol> body) */
  inner: string;
  /** Presentational attributes from root <svg> (e.g. fill="none" stroke="currentColor") */
  rootAttrs: string;
  /** Search tags derived from filename */
  tags: string[];
}

/**
 * Optimize an SVG icon for sprite inclusion.
 *
 * @param raw - Raw SVG file content
 * @param name - Icon name (used as symbol ID)
 * @param options - Optimization options
 */
/** @codexApi {"parent":"pithy.vite-plugin-icons.optimize","name":"optimizeIcon","stability":"stable","signature":"(raw: string, name: string, options: { prefix?: string; enforceCurrentColor?: boolean }) => OptimizedIcon"} */
export function optimizeIcon(
  raw: string,
  name: string,
  options: { prefix?: string; enforceCurrentColor?: boolean } = {}
): OptimizedIcon {
  const { prefix = '', enforceCurrentColor: shouldEnforce = true } = options;

  // Sanitize name for use as XML id and URL fragment identifier
  const safeName = name.replace(/[^a-z0-9-_]/gi, '-');

  let svg = raw;

  // Strip non-content elements
  svg = svg.replace(STRIP_PI, '');
  svg = svg.replace(STRIP_DOCTYPE, '');
  svg = svg.replace(STRIP_COMMENTS, '');
  svg = svg.replace(STRIP_ELEMENTS, '');
  svg = svg.replace(STRIP_ATTRS, '');
  svg = svg.replace(STRIP_EVENT_HANDLERS, '');
  svg = svg.replace(STRIP_JS_HREF, '');

  // Safety net: ensure no <script tags survived regex stripping (defense-in-depth)
  if (/<script\b/i.test(svg)) {
    // Aggressively strip any remaining script-like content
    svg = svg.replace(/<script\b[^>]*>?[\s\S]*?(?:<\/script>|$)/gi, '');
    console.warn(
      `[pithy:icons] Residual <script> tag detected and stripped in icon "${name}"`
    );
  }

  // Enforce currentColor for design system integration
  if (shouldEnforce) {
    svg = enforceCurrentColor(svg);
  }

  const viewBox = extractViewBox(svg);
  const rootAttrs = extractRootAttrs(svg);
  const inner = extractSvgInner(svg);

  // Derive search tags from filename (e.g. "arrow-left" → ["arrow", "left"])
  const tags = safeName.split(/[-_]/).filter(Boolean);

  return {
    id: prefix ? `${prefix}${safeName}` : safeName,
    viewBox,
    inner,
    rootAttrs,
    tags,
  };
}

// ---------------------------------------------------------------------------
// Sprite generation
// ---------------------------------------------------------------------------

/**
 * Generate an SVG sprite sheet from optimized icons.
 */
/** @codexApi {"parent":"pithy.vite-plugin-icons.optimize","name":"generateSprite","stability":"stable","signature":"(icons: OptimizedIcon[]) => string"} */
export function generateSprite(icons: OptimizedIcon[]): string {
  const symbols = icons
    .map(icon => {
      const attrs = icon.rootAttrs ? ` ${icon.rootAttrs}` : '';
      // id is already sanitized to [a-zA-Z0-9-_], viewBox validated to numeric — escape as defense-in-depth
      return `<symbol id="${escapeXmlAttr(icon.id)}" viewBox="${escapeXmlAttr(icon.viewBox)}"${attrs}>${icon.inner}</symbol>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols}\n</svg>`;
}
