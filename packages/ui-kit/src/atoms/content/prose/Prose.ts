/** @codex
{
  "id": "pithy.ui-kit.prose",
  "title": "<Prose> Docs Component",
  "category": "feature",
  "risk": "low"
}
*/

import { captureChildren, declareSlots, readChildPayload } from '@pithyjs/core';

/**
 * Reading-measure / density variants.
 *
 * `md` is the base `.u-prose` measure (65ch) and emits **no** variant class —
 * `.u-prose-md` does not exist in the design system.
 */
/** @codexApi {"parent":"pithy.ui-kit.prose","name":"PROSE_SIZES","stability":"experimental","signature":"readonly ['sm','md','lg','xl']"} */
export const PROSE_SIZES = ['sm', 'md', 'lg', 'xl'] as const;

/** @codexApi {"parent":"pithy.ui-kit.prose","name":"ProseSize","stability":"experimental","signature":"type ProseSize = 'sm' | 'md' | 'lg' | 'xl'"} */
export type ProseSize = (typeof PROSE_SIZES)[number];

/**
 * Tag names `as` may resolve to.
 *
 * A whitelist rather than a free-form string: `as` can arrive from a persisted
 * site-builder document, and `document.createElement(untrusted)` would let that
 * document choose the element (`<script>`, `<iframe>`, …).
 */
/** @codexApi {"parent":"pithy.ui-kit.prose","name":"PROSE_ELEMENTS","stability":"experimental","signature":"readonly ['div','article','section','main','aside']"} */
export const PROSE_ELEMENTS = [
  'div',
  'article',
  'section',
  'main',
  'aside',
] as const;

/** @codexApi {"parent":"pithy.ui-kit.prose","name":"ProseElement","stability":"experimental","signature":"type ProseElement = 'div' | 'article' | 'section' | 'main' | 'aside'"} */
export type ProseElement = (typeof PROSE_ELEMENTS)[number];

/**
 * Body content for a prose container. Strings are inserted as text (never HTML
 * — avoids injection and stray `{{ }}` interpolation); a `Node` is appended
 * as-is; a `{ el, destroy }` pair mounts a ui-kit component and its cleanup is
 * tracked. Mirrors `CalloutContent`.
 */
/** @codexApi {"parent":"pithy.ui-kit.prose","name":"ProseContent","stability":"experimental","signature":"type ProseContent = string | Node | { el: HTMLElement | DocumentFragment; destroy?: () => void }"} */
export type ProseContent =
  | string
  | Node
  | { el: HTMLElement | DocumentFragment; destroy?: () => void };

/** @codexApi {"parent":"pithy.ui-kit.prose","name":"ProseProps","stability":"experimental","signature":"interface ProseProps"} */
export interface ProseProps {
  /**
   * Optional body content, for callers that build the document in TypeScript
   * rather than as projected children. Rendered **after** any projected
   * children (see {@link Prose}).
   */
  content?: ProseContent;
  /**
   * Reading measure. `"md"` (default) is the base 65ch measure and emits no
   * variant class; `"sm" | "lg" | "xl"` add `.u-prose-{size}`.
   */
  size?: ProseSize;
  /** Semantic element to render. Default `"div"` — see {@link Prose}. */
  as?: ProseElement;
  /**
   * Accessible name for the container.
   *
   * **Only applied when `as` is `article` | `section` | `main` | `aside`.** At
   * the default `as="div"` the element is `role=generic`, where ARIA-in-HTML
   * *prohibits* `aria-label` — browsers and screen readers ignore it, so
   * setting it would give the false impression that the region is named. Supply
   * it together with a nameable `as` (it is what promotes a `<section>` to a
   * navigable `region` landmark); on a `div` it is dropped with a DEV warning.
   */
  ariaLabel?: string;
  /** Extra class names appended after `ui-prose` / `u-prose`. */
  class?: string;
  /** `id` for the container (useful as a skip-link / `aria-labelledby` target). */
  id?: string;
}

/**
 * Elements whose implicit role can carry an accessible name.
 *
 * `div` is excluded on purpose: it maps to `role=generic`, where ARIA-in-HTML
 * prohibits `aria-label` (and browsers/AT ignore it). `section` is included
 * because a name is exactly what promotes it from generic to a `region`
 * landmark.
 */
const NAMEABLE_ELEMENTS: readonly ProseElement[] = [
  'article',
  'section',
  'main',
  'aside',
];

/**
 * Size → utility class, as **literal** strings.
 *
 * Deliberately a static map rather than an interpolated template string: the
 * design-system Vite plugin generates utility CSS by scanning source text for
 * class names (it walks `@pithyjs/ui-kit/src` for exactly this reason). An
 * interpolated name is invisible to that scan, so `.u-prose-xl` would silently
 * ship with no CSS in any app that never spells the class out itself.
 *
 * `md` maps to the empty string: it is the base `.u-prose` measure, and
 * `.u-prose-md` does not exist in the design system.
 */
const SIZE_CLASS: Record<ProseSize, string> = {
  sm: 'u-prose-sm',
  md: '',
  lg: 'u-prose-lg',
  xl: 'u-prose-xl',
};

/**
 * Mount prose content into the host element. Identical contract to
 * `<Callout>`'s `mountContent`: strings become **text**, Nodes are appended,
 * and `{ el, destroy }` components are appended with their `destroy` tracked.
 */
function mountContent(
  content: ProseContent,
  into: HTMLElement,
  disposers: Array<() => void>
): void {
  if (typeof content === 'string') {
    into.textContent = content;
  } else if (content instanceof Node) {
    into.appendChild(content);
  } else if (content && typeof content === 'object' && 'el' in content) {
    into.appendChild(content.el);
    if (typeof content.destroy === 'function') disposers.push(content.destroy);
  }
}

/**
 * Long-form content ("prose") wrapper for docs and articles.
 *
 * A deliberately thin semantic container: it applies the design-system
 * `.u-prose` utility (plus the `.u-prose-{size}` measure variant) and projects
 * its children. **All element-level typographic treatment — vertical rhythm,
 * link/inline-code/blockquote/table/figure chrome — lives in `.u-prose` in
 * `@pithyjs/design-system`, not here**, so the same treatment is available to
 * consumers that use the utility class without the component. `prose.scss`
 * only carries the component-level hook.
 *
 * **Default element is `<div>`, deliberately.** `<article>` is tempting for
 * long-form copy, but `Prose` is a *generic* typographic wrapper — it is used
 * for a docs page body, a CMS blob, a comment, a changelog entry. `<div>`
 * contributes no implicit role, so it can never invent a spurious landmark or
 * `article` region inside a page that already has real ones. When the content
 * genuinely *is* a self-contained composition, `as="article"` is one prop away.
 *
 * **Content precedence.** Projected children are the primary authoring path and
 * render first; the optional `content` prop is appended after them. Both are
 * rendered — nothing is silently dropped — so a caller that supplies both gets
 * a predictable children-then-content document order.
 *
 * - Strings in `content` are inserted as text, never HTML.
 * - `destroy()` drains every disposer (projected children + content component)
 *   and empties the DOM; a second call is a no-op.
 *
 * @param props - {@link ProseProps}
 * @returns The prose element and its `destroy` teardown.
 *
 * @example Projected children — the normal path, no HTML parsing involved.
 * ```html
 * <Prose as="'article'" size="'lg'">
 *   <h2>Signals</h2>
 *   <p>Components never re-render.</p>
 * </Prose>
 * ```
 *
 * @example Building the document in TypeScript.
 * ```ts
 * const { el, destroy } = Prose({ as: 'article', size: 'lg' });
 * el.append(heading, paragraph); // real nodes — no HTML string anywhere
 * ```
 *
 * @remarks
 * Prose applies typography; it never parses HTML. `content` strings are inserted
 * with `textContent`, so a string can never introduce markup. If you are
 * rendering Markdown or any other untrusted source, **sanitize it first** — the
 * output of a Markdown renderer is not safe by default (most permit raw inline
 * HTML). Assigning an unsanitized string to `innerHTML` here is an XSS vector,
 * and putting it inside a Prose element does nothing to mitigate that.
 */
/** @codexApi {"parent":"pithy.ui-kit.prose","name":"Prose","stability":"experimental","signature":"(props?: ProseProps) => { el: HTMLElement; destroy: () => void }"} */
export function Prose({
  content,
  size = 'md',
  as = 'div',
  ariaLabel,
  class: className,
  id,
}: ProseProps = {}): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];

  const safeAs: ProseElement = PROSE_ELEMENTS.includes(as) ? as : 'div';
  if (import.meta.env?.DEV && !PROSE_ELEMENTS.includes(as)) {
    console.warn(
      `[<Prose>] Invalid as: "${as}". Expected one of: ${PROSE_ELEMENTS.join(
        ', '
      )}. Falling back to "div".`
    );
  }

  const safeSize: ProseSize = PROSE_SIZES.includes(size) ? size : 'md';
  if (import.meta.env?.DEV && !PROSE_SIZES.includes(size)) {
    console.warn(
      `[<Prose>] Invalid size: "${size}". Expected one of: ${PROSE_SIZES.join(
        ', '
      )}. Falling back to "md".`
    );
  }

  // Claim projected children FIRST — before any element is built and before any
  // inner component could call renderChildren() and adopt them (the bug fixed in
  // #187). Unlike <Callout>, which discards the capture, prose children ARE the
  // document: the fragment is mounted below and its destroy is chained so any
  // compiled bindings inside it are torn down.
  //
  // The guard must mean "there is a projection addressed to THIS call", not
  // "some component is rendering somewhere". `__pithyComponentContext` alone is
  // the second thing: bindComponentsTags sets it for the whole duration of every
  // `componentFn(props)`, so a parent that composes prose imperatively —
  // `const body = Prose({ content }); return html\`<div>${body.el}<slot></slot></div>\``
  // — would have its OWN context consumed and cleared here (captureChildren()
  // does both), leaving its `<slot>` empty and its html() scope gone. Gating on
  // an actual payload (the registry injection, or a non-empty `__childAstNodes`)
  // keeps a childless ambient context untouched, and still keeps a direct
  // `Prose({...})` call free of renderChildren()'s "Called outside component
  // render context" DEV warning.
  const { astNodes, projected, slot, named } = readChildPayload();
  let childFragment: DocumentFragment | null = null;
  if (projected || astNodes || slot) {
    const captured = captureChildren();
    disposers.push(captured.destroy);
    childFragment = captured.el;
  } else if (named) {
    // Named-only content may be an ambient parent's: mark it read, never consume it.
    declareSlots();
  }

  const el = document.createElement(safeAs);
  el.classList.add('ui-prose', 'u-prose');
  const sizeClass = SIZE_CLASS[safeSize];
  if (sizeClass) el.classList.add(sizeClass);
  if (className) el.classList.add(...className.split(/\s+/).filter(Boolean));
  if (id) el.id = id;

  // Trim and only set a non-empty accessible name — a whitespace-only aria-label
  // is an a11y anti-pattern (an "empty" accessible name).
  //
  // And only on an element whose role can actually carry a name: a plain <div>
  // is `role=generic`, where ARIA-in-HTML PROHIBITS aria-label. Browsers and AT
  // drop it, so setting it there is worse than useless — it reads as a named
  // region in the source while being anonymous to a screen-reader user. axe-core
  // reports this as `aria-prohibited-attr` *incomplete*, not a violation, so an
  // axe assertion alone will not catch it.
  const trimmedLabel = ariaLabel?.trim();
  if (trimmedLabel && NAMEABLE_ELEMENTS.includes(safeAs)) {
    el.setAttribute('aria-label', trimmedLabel);
  } else if (import.meta.env?.DEV && ariaLabel !== undefined) {
    console.warn(
      trimmedLabel
        ? `[<Prose>] ariaLabel is ignored on as="${safeAs}" (role=generic, where aria-label is prohibited). Use one of: ${NAMEABLE_ELEMENTS.join(
            ', '
          )}.`
        : '[<Prose>] ariaLabel is empty or whitespace-only; ignoring it.'
    );
  }

  if (childFragment) el.appendChild(childFragment);
  // Appended after the children so both sources render in a predictable order.
  // `textContent =` would wipe the children, so a string body is appended as a
  // text node once children exist.
  if (content !== undefined) {
    if (typeof content === 'string' && childFragment) {
      el.appendChild(document.createTextNode(content));
    } else {
      mountContent(content, el, disposers);
    }
  }

  return {
    el,
    // Drain every disposer even if one throws — a throwing content destroy must
    // not strand the projected-children cleanup. Idempotent: a second call is a
    // no-op (disposers are cleared).
    destroy: (): void => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<Prose>] a disposer threw during teardown', err);
          }
        }
      }
      disposers.length = 0;
      el.replaceChildren();
    },
  };
}
