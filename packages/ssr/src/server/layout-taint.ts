/** @codex
{
  "id": "pithy.ssr.layout-taint",
  "title": "Layout Taint (server-only)",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * Make unmeasurable layout *unmistakable*, so components never need to know
 * they are being rendered on a server.
 *
 * ## The problem this replaces
 *
 * A server DOM has no layout engine, so `offsetWidth` and
 * `getBoundingClientRect()` do not throw — they return **0**. Zero is a
 * plausible answer, so a component writes it straight into an inline style and
 * ships a broken value (`inline-size: 0px` on a tab indicator renders it
 * invisible, and nothing re-runs to correct it).
 *
 * The only fixes available at the call site are guards, which means every author
 * of every component has to know that static rendering exists.
 *
 * ## The idea
 *
 * Return `NaN` instead of `0`, and strip what it touches on the way out.
 *
 * `NaN` is the one value in JavaScript that **propagates through arithmetic**:
 * `offsetLeft - clientWidth + offsetWidth` is `NaN` if any input is. So a
 * measurement taints every value derived from it, however many steps later, with
 * no tracking machinery. When such a value reaches the DOM it lands in the
 * markup as the literal `NaN` — `inline-size: NaNpx` — which
 * {@link stripTaintedStyles} then removes.
 *
 * The result is that a component measures freely, writes freely, and the
 * measurement-derived writes simply never reach the output.
 *
 * ## What this does NOT change
 *
 * Only *layout* accessors are tainted. Reading a CSS **value** (a custom
 * property, `direction`) is genuinely correct on the server, and stays correct.
 *
 * ## Known limits
 *
 * - **Comparisons against NaN are always false.** Code branching on
 *   `rect.height === 0` takes the other branch server-side. That path was
 *   already meaningless (it was comparing against a fabricated zero), but it is
 *   a behaviour change, not a no-op.
 * - **A comparison can launder the taint.** `publishHeaderOffset` reduces with
 *   `if (height > tallest) tallest = height`; `NaN > 0` is false, so `tallest`
 *   stays `0` and a clean `0px` is written. Verified latent rather than live:
 *   that value lands on `documentElement`, and the static shell builds its own
 *   `<html>` element, so it is never serialized. It would become real if the
 *   shell ever emitted `documentElement`'s style, or if the same reduce-then-
 *   write shape appeared on an element inside the app container.
 * - **A measurement coerced to a string before use** (`String(x)`, `toFixed`)
 *   still yields `"NaN"` and is still caught; one coerced with `|| 0` or
 *   `Number.isNaN` guards is not, by construction — that is the author opting
 *   out.
 * - **Only inline styles are stripped.** A measurement written to an attribute
 *   or to `textContent` would render a literal `NaN`. No component does that
 *   today, but the strip would need extending if one did.
 *
 * @module server/layout-taint
 */

/** Layout accessors: answered by a layout engine, absent on the server. */
const LAYOUT_NUMBER_PROPS = [
  'offsetWidth',
  'offsetHeight',
  'offsetTop',
  'offsetLeft',
  'clientWidth',
  'clientHeight',
  'clientTop',
  'clientLeft',
  'scrollWidth',
  'scrollHeight',
] as const;

/** Restores installed by {@link installLayoutTaint}, applied on teardown. */
type Restore = () => void;

/**
 * A rect whose every field is tainted, and which is safe to coerce.
 *
 * Symbol keys answer `undefined` on purpose. A trap that returned `NaN` for
 * *every* key handed back a number for `Symbol.toPrimitive`, so `${rect}` tried
 * to call it: `TypeError: number NaN is not a function`. During SSR that throw
 * is caught by the renderer and the component's subtree is dropped — the silent
 * component loss this module exists to prevent, reintroduced for the stringify
 * idiom. With symbols absent, coercion falls back to `toString`/`valueOf`, both
 * of which are provided and both of which stay tainted.
 */
function taintedRect(): object {
  return new Proxy(
    {},
    {
      get(_target, key) {
        if (typeof key === 'symbol') return undefined;
        if (key === 'toJSON') return () => ({});
        if (key === 'toString') return () => 'NaN';
        if (key === 'valueOf') return () => Number.NaN;
        return Number.NaN;
      },
    }
  );
}

/**
 * Replace layout accessors on a happy-dom window with tainted (`NaN`) versions.
 *
 * @param window - The happy-dom window whose prototypes to patch.
 * @returns A function restoring the original accessors.
 */
/** @codexApi {"parent":"pithy.ssr.layout-taint","name":"installLayoutTaint","stability":"experimental","signature":"(window: unknown) => () => void"} */
export function installLayoutTaint(window: unknown): Restore {
  const w = window as Record<string, { prototype: object }>;
  const restores: Restore[] = [];

  const elementProto = w.Element?.prototype;
  const htmlProto = w.HTMLElement?.prototype;

  // `offsetParent === null` is the platform's own "this element has no box"
  // signal — it is what a browser reports for a `display: none` subtree, and
  // well-written components already branch on it to skip positioning. On a
  // server *nothing* has a box, so answering `null` is not a trick: it is the
  // truthful answer, and it routes components down the path they already have
  // for the unrendered case.
  if (htmlProto) {
    const original = Object.getOwnPropertyDescriptor(htmlProto, 'offsetParent');
    Object.defineProperty(htmlProto, 'offsetParent', {
      configurable: true,
      get: () => null,
    });
    restores.push(() => {
      if (original) Object.defineProperty(htmlProto, 'offsetParent', original);
      else delete (htmlProto as Record<string, unknown>).offsetParent;
    });
  }

  for (const prop of LAYOUT_NUMBER_PROPS) {
    for (const proto of [htmlProto, elementProto]) {
      if (!proto) continue;
      const original = Object.getOwnPropertyDescriptor(proto, prop);
      if (!original) continue;
      Object.defineProperty(proto, prop, {
        configurable: true,
        get: () => Number.NaN,
      });
      restores.push(() => Object.defineProperty(proto, prop, original));
    }
  }

  // `getBoundingClientRect()` always returns a rect, so every field of it is a
  // measurement and the whole object is tainted.
  const rectProto = elementProto as Record<string, unknown> | undefined;
  if (rectProto && typeof rectProto.getBoundingClientRect === 'function') {
    const original = rectProto.getBoundingClientRect;
    rectProto.getBoundingClientRect = () => taintedRect();
    restores.push(() => {
      rectProto.getBoundingClientRect = original;
    });
  }

  // `getClientRects()` answers a length of **0** — the truthful "no boxes" count
  // and the second standard "am I rendered?" idiom after `offsetParent`, so
  // `rects.length === 0` keeps working.
  //
  // Indexing still yields a tainted rect rather than `undefined`, which is
  // deliberately inconsistent with that length. A browser really does return an
  // empty list here, so `rects[0].width` throws there too — but a throw during
  // SSR is caught by the renderer, which drops the component's whole subtree.
  // Silent component loss is the exact failure this module exists to prevent, so
  // an unguarded index degrades to `NaN` (and gets stripped) instead of taking
  // the page down with it.
  if (rectProto && typeof rectProto.getClientRects === 'function') {
    const original = rectProto.getClientRects;
    const emptyish = new Proxy(
      { length: 0 },
      {
        get(target, key) {
          if (key === 'length') return 0;
          if (key === 'item') return () => null;
          if (key === Symbol.iterator) return function* () {};
          if (typeof key === 'string' && /^\d+$/.test(key))
            return taintedRect();
          return Reflect.get(target, key);
        },
      }
    );
    rectProto.getClientRects = () => emptyish;
    restores.push(() => {
      rectProto.getClientRects = original;
    });
  }

  return () => {
    for (const restore of restores) restore();
  };
}

/**
 * Does this declaration value carry the taint?
 *
 * `NaN` inside a quoted string is a literal an author wrote (`content: "NaN"`),
 * not a measurement, so it is left alone.
 */
function isTaintedValue(value: string): boolean {
  return value.replace(/"[^"]*"|'[^']*'/g, '').includes('NaN');
}

/**
 * Remove measurement-derived declarations from a rendered tree, **before** it is
 * serialized.
 *
 * ## Why this operates on the DOM, not the HTML string
 *
 * An earlier version regex-matched `style="…"` in the serialized output. That
 * cannot tell an element's style attribute from the same characters appearing
 * anywhere else — inside an inline `<script>`, or in app-authored markup — and
 * `renderToString()` accepts arbitrary application content, so the failure mode
 * was silent output corruption. Walking real elements removes that whole class:
 * a declaration is only ever dropped from an actual `CSSStyleDeclaration`.
 *
 * @param root - Container whose subtree to clean. The root itself is included.
 * @param onDrop - Called with each dropped `prop: value`, so the caller can
 *   report it. Silence is the failure mode: a style vanishing without a trace is
 *   what makes a stray `NaN` hard to explain later.
 */
/** @codexApi {"parent":"pithy.ssr.layout-taint","name":"stripTaintedStyles","stability":"experimental","signature":"(root: Element, onDrop?: (declaration: string) => void) => void"} */
export function stripTaintedStyles(
  root: Element,
  onDrop?: (declaration: string) => void
): void {
  const scope = root.hasAttribute?.('style')
    ? [root, ...Array.from(root.querySelectorAll('[style]'))]
    : Array.from(root.querySelectorAll('[style]'));

  for (const element of scope) {
    const style = (element as unknown as { style?: CSSStyleDeclaration }).style;
    if (!style) continue;

    // Snapshot first: removing a property mutates the live index.
    const properties: string[] = [];
    for (let i = 0; i < style.length; i += 1) {
      const name = style.item(i);
      if (name) properties.push(name);
    }

    for (const name of properties) {
      const value = style.getPropertyValue(name);
      if (!isTaintedValue(value)) continue;
      onDrop?.(`${name}: ${value.trim()}`);
      style.removeProperty(name);
    }

    // happy-dom keeps an empty `style=""`; a browser-shaped tree would not.
    if (style.length === 0) element.removeAttribute('style');
  }
}

/**
 * Geometry properties whose value is almost always a measurement when written
 * inline. A legitimate `inline-size: 0px` in *static* output is vanishingly
 * rare; a laundered measurement is the likely explanation.
 */
const GEOMETRY_PROPERTIES = [
  'inline-size',
  'block-size',
  'width',
  'height',
  'inset-inline-start',
  'inset-block-start',
  '--app-header-offset',
];

// `top` and `left` are deliberately absent. `style="top: 0; left: 0"` is the
// ordinary absolutely-positioned-overlay idiom, hand-written and legitimate, and
// it appears often enough that including it drowned the genuine laundered-`0px`
// hit this detector exists to surface.

/**
 * `prop: 0px` / `prop: 0` / `transform: translateX(0px)` and friends.
 *
 * The property must start at a declaration boundary. Without that anchor,
 * `width` matches inside `min-width: 0` — the standard flexbox idiom, written by
 * hand and entirely legitimate — which the first real build promptly flagged.
 */
const SUSPICIOUS_ZERO = new RegExp(
  `(?:^|;)\\s*(?:(?:${GEOMETRY_PROPERTIES.map(p => p.replace(/-/g, '\\-')).join('|')})\\s*:\\s*0(?:px)?\\s*(?=;|"|$)` +
    `|transform\\s*:\\s*translate[XY]?\\(\\s*0(?:px)?\\s*(?:,\\s*0(?:px)?\\s*)?\\))`,
  'g'
);

/**
 * Find zero-valued geometry in emitted HTML — the fingerprint of a measurement
 * that escaped the taint.
 *
 * ## Why a detector and not a fix
 *
 * {@link installLayoutTaint} makes a measurement self-identifying, but a
 * *comparison* can launder it back to a clean number: `publishHeaderOffset`
 * reduces with `if (height > tallest)`, and `NaN > 0` is false, so `tallest`
 * stays `0` and a perfectly ordinary `0px` is written. Nothing in the output
 * distinguishes that from a legitimate zero, and comparison semantics cannot be
 * changed — so the hole cannot be closed, only watched.
 *
 * This is deliberately a **heuristic**. It reports rather than throws, because a
 * genuine zero is possible and failing a build on a guess is worse than the bug
 * it guards.
 *
 * @param html - Serialized HTML for one page.
 * @returns The suspicious declarations found, in document order.
 */
/** @codexApi {"parent":"pithy.ssr.layout-taint","name":"findSuspiciousGeometry","stability":"experimental","signature":"(html: string) => string[]"} */
export function findSuspiciousGeometry(html: string): string[] {
  const found: string[] = [];

  for (const match of html.matchAll(/style="([^"]*)"/g)) {
    const body = match[1];
    if (!body) continue;
    for (const hit of body.matchAll(SUSPICIOUS_ZERO)) {
      const declaration = hit[0].replace(/^[;\s]+/, '').trim();
      if (declaration) found.push(declaration);
    }
  }

  return found;
}
