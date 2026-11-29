/** @codex
{
  "id": "pithy.ui-kit.chart-svg",
  "title": "Chart SVG Scaffold",
  "category": "runtime"
}
*/

/**
 * The bare mechanics of building an SVG that a chart can draw into: namespaced
 * element creation and attribute setting, nothing else. Value-to-mark maths
 * lives in `geometry/`.
 *
 * ## Which charts use this, and why the others deliberately do not
 *
 * `<Donut>`, `<Gauge>` and the point plots are SVG because an arc and a
 * polyline ARE paths. `<Bars>`, `<StackedBar>` and the category axis are DOM,
 * because their marks are text, rectangles and numerals — and DOM buys three
 * things SVG cannot give at any price: `text-overflow: ellipsis` on a label too
 * long for its slot, `font-variant-numeric: tabular-nums` so a value column
 * does not jitter as its digits change, and text that scales with the reader's
 * own font setting rather than with a `viewBox` transform (WCAG 1.4.4).
 *
 * So this module going unused by three of the six charts is not an
 * inconsistency to tidy away; it is the medium following the mark.
 *
 * The root is always `aria-hidden`, because the accessible representation is
 * the data table (see `a11y-table.ts`). An exposed SVG would give a
 * screen-reader user a second, worse rendering — a stack of unnamed graphic
 * nodes — competing with the table. `focusable="false"` covers the IE legacy
 * that still surfaces in some engines' tab order.
 */

import { SVG_NS } from '../../../shared/common';

/** Attribute values an SVG element accepts here. `null` removes the attribute. */
/** @codexApi {"parent":"pithy.ui-kit.chart-svg","name":"SvgAttrs","stability":"internal","signature":"Record<string, string | number | null | undefined>"} */
export type SvgAttrs = Record<string, string | number | null | undefined>;

/**
 * Set (or remove) attributes on an SVG element.
 *
 * Numbers are stringified by the DOM; `null` and `undefined` remove the
 * attribute rather than writing the words "null" or "undefined", which is what
 * `setAttribute` would otherwise do and what silently breaks a `d` or a
 * `stroke-dasharray`.
 *
 * @param el - Target element.
 * @param attrs - Attribute map.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-svg","name":"setSvgAttrs","stability":"internal","signature":"(el: Element, attrs: SvgAttrs) => void"} */
export function setSvgAttrs(el: Element, attrs: SvgAttrs): void {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined) el.removeAttribute(name);
    else el.setAttribute(name, String(value));
  }
}

/**
 * Create a namespaced SVG child element.
 *
 * @param tag - SVG element name, e.g. `"circle"`, `"path"`, `"g"`.
 * @param attrs - Attributes to apply.
 * @param parent - Optional parent to append to.
 * @returns The new element.
 *
 * @example
 * ```typescript
 * svgElement('circle', { cx: 75, cy: 75, r: 62, fill: 'none' }, ring);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-svg","name":"svgElement","stability":"internal","signature":"(tag: string, attrs?: SvgAttrs, parent?: Element) => SVGElement"} */
export function svgElement(
  tag: string,
  attrs: SvgAttrs = {},
  parent?: Element
): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  setSvgAttrs(el, attrs);
  parent?.appendChild(el);
  return el;
}

/**
 * Create a chart's root `<svg>`: namespaced, scaled by its `viewBox`, and
 * hidden from assistive technology.
 *
 * `preserveAspectRatio` is left at its default (`xMidYMid meet`) so the
 * drawing scales into whatever box CSS gives it without distorting — the
 * component sets the box with logical properties and design tokens; the
 * geometry inside stays in user units.
 *
 * @param viewBox - The `viewBox` value, e.g. `"0 0 150 150"`.
 * @param className - Class applied to the root, e.g. `"ui-donut-svg"`.
 * @returns The root `<svg>` element.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-svg","name":"createChartSvg","stability":"internal","signature":"(viewBox: string, className: string) => SVGSVGElement"} */
export function createChartSvg(
  viewBox: string,
  className: string
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  setSvgAttrs(svg, {
    viewBox,
    // The data lives in the table next to it — see the module docblock.
    'aria-hidden': 'true',
    focusable: 'false',
    role: 'presentation',
  });
  svg.setAttribute('class', className);
  return svg;
}
