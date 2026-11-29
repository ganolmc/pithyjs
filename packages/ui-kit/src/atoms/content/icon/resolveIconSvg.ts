/** @codex
{
  "id": "pithy.ui-kit.icon-resolve",
  "title": "Icon SVG Resolution (Sprite + Built-in)",
  "category": "runtime"
}
*/

/**
 * Resolve an icon name to an SVG element.
 *
 * Returns a ready-to-append `<svg>` element, trying in order:
 * - App sprite → `<svg><use href="sprite#name"/></svg>` (app always wins)
 * - Built-in → inline `<svg>` shipped with UI Kit (zero app setup required)
 * - Neither → placeholder (dashed circle + "?") with DEV warning
 * - No name → `null`
 */

// Relative import to avoid self-referencing package alias (@pithyjs/ui-kit/icons).
// Maps to: packages/ui-kit/src/icons/index.ts
import { getBuiltinIcon, lookupIcon } from '../../../icons';
import { SVG_NS } from '../../../shared/common';

export interface ResolvedIcon {
  /** The SVG element to append */
  svg: SVGSVGElement;
  /** Whether this is a missing-icon placeholder */
  missing: boolean;
}

/**
 * Try to resolve `name` from the icon sprite registry.
 *
 * @returns A resolved icon with `svg` and `missing` flag, or `null` if no name was provided.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-resolve","name":"resolveIconSvg","stability":"stable","signature":"(name: string | undefined) => ResolvedIcon | null"} */
export function resolveIconSvg(name: string | undefined): ResolvedIcon | null {
  const trimmed = name?.trim();
  if (!trimmed) return null;

  const result = lookupIcon(trimmed);

  if (result) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    if (result.viewBox) {
      svg.setAttribute('viewBox', result.viewBox);
    }
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', result.href);
    svg.appendChild(use);
    return { svg, missing: false };
  }

  // Built-in fallback — inline SVG shipped with UI Kit, so component-owned
  // functional icons resolve even when the app has no sprite for them.
  const builtin = getBuiltinIcon(trimmed);
  if (builtin) {
    const svg = parseInlineSvg(builtin, trimmed);
    if (svg) return { svg, missing: false };
  }

  // Missing icon — placeholder: dashed circle + "?"
  if (import.meta.env?.DEV) {
    console.warn(
      `[<Icon>] name="${name}" not found in icon registry and no children provided. ` +
        `Either register a sprite with registerIconSprite() or pass inline SVG as children.`
    );
  }

  return { svg: createMissingIconSvg(), missing: true };
}

/**
 * Parse inline SVG markup into a fresh, detached `<svg>` element.
 *
 * Each icon's markup is parsed once and cached; callers get a clone, since the
 * same icon may be mounted in several places at once.
 *
 * Returns `null` when `markup` has no `<svg>` root, so the caller falls through
 * to the missing-icon placeholder rather than mounting a stray element.
 */
function parseInlineSvg(markup: string, name: string): SVGSVGElement | null {
  let prototypeSvg = inlineSvgCache.get(markup);

  if (!prototypeSvg) {
    const template = document.createElement('template');
    template.innerHTML = markup.trim();
    const parsed = template.content.firstElementChild;

    if (!parsed || parsed.tagName.toLowerCase() !== 'svg') {
      // Distinct from the "not registered" warning below: the icon *was*
      // registered, its markup is just unusable.
      if (import.meta.env?.DEV) {
        console.warn(
          `[<Icon>] built-in icon "${name}" was registered with markup that has no <svg> root — ` +
            `falling back to the missing-icon placeholder.`
        );
      }
      return null;
    }

    if (hasExecutableContent(parsed)) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[<Icon>] built-in icon "${name}" was rejected because its markup contains ` +
            `<script>, <foreignObject>, an on* attribute, or a javascript: URL — ` +
            `falling back to the missing-icon placeholder.`
        );
      }
      return null;
    }

    prototypeSvg = parsed as SVGSVGElement;

    // Bound the cache. Registration is normally a startup-time concern with a
    // handful of icons, but re-registering a name with fresh markup would
    // otherwise grow this map forever. Clearing wholesale (rather than LRU
    // bookkeeping) is fine: entries are cheap to reparse and the limit sits far
    // above any realistic icon count.
    if (inlineSvgCache.size >= INLINE_SVG_CACHE_LIMIT) {
      inlineSvgCache.clear();
    }
    inlineSvgCache.set(markup, prototypeSvg);
  }

  const svg = prototypeSvg.cloneNode(true) as SVGSVGElement;
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}

/**
 * Reject icon markup that can execute code once mounted.
 *
 * `registerBuiltinIcon()` is public API, so markup could originate somewhere
 * less trustworthy than our own catalog. Parsing happens inside an inert
 * `<template>`, which already neutralises `<script>` (elements inserted via
 * `innerHTML` never execute, even after cloning) — but `on*` handlers,
 * `javascript:` URLs and `<foreignObject>`-hosted HTML *do* run once the clone
 * is appended to the live document.
 *
 * Mirrors what the `pithyIcons()` build plugin already strips from sprite SVGs,
 * so both icon sources hold the same line. Rejecting outright (and surfacing it)
 * beats silently sanitising: bad icon markup is a bug worth seeing.
 *
 * Scope: a targeted denylist of the executable vectors above — deliberately not
 * a general SVG validator. An allowlist of shapes would reject legitimate icons
 * that use `<defs>`, gradients, masks or `<use>`. Callers should still treat
 * icon markup as trusted, developer-authored content.
 */
function hasExecutableContent(root: Element): boolean {
  if (root.querySelector('script, foreignObject')) return true;

  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of el.attributes) {
      const attrName = attr.name.toLowerCase();
      if (attrName.startsWith('on')) return true;
      if (
        (attrName === 'href' || attrName === 'xlink:href') &&
        /^\s*javascript:/i.test(attr.value)
      ) {
        return true;
      }
    }
  }

  return false;
}

/** Parsed-once cache of built-in SVG markup, keyed by the markup itself. */
const inlineSvgCache = new Map<string, SVGSVGElement>();

/** Upper bound on {@link inlineSvgCache} entries before it is reset. */
const INLINE_SVG_CACHE_LIMIT = 64;

function createMissingIconSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');

  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', '12');
  circle.setAttribute('cy', '12');
  circle.setAttribute('r', '10');
  circle.setAttribute('stroke-dasharray', '4 3');
  svg.appendChild(circle);

  const text = document.createElementNS(SVG_NS, 'text');
  text.setAttribute('x', '12');
  text.setAttribute('y', '16');
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('fill', 'currentColor');
  text.setAttribute('stroke', 'none');
  text.setAttribute('font-size', '12');
  text.textContent = '?';
  svg.appendChild(text);

  return svg;
}
