/** @codex
{
  "id": "pithy.ui-kit.card",
  "title": "<Card> Organism",
  "category": "feature",
  "risk": "medium"
}
*/

import { captureChildren } from '@pithyjs/core';
import { effect } from '@pithyjs/signals';
import { isSafeHref } from '@pithyjs/shared';
import { cleanupRouterDirectives } from '@pithyjs/router';
import { captureSlot, extractSlot } from '../../shared/slots';
import { generateSectionHeadingId, validateEnum } from '../../shared/section';
import { ORIENTATIONS, type Orientation } from '../../shared/types';
import {
  CARD_VARIANTS,
  CARD_PADDINGS,
  CARD_RADII,
  CARD_MEDIA_ASPECTS,
  type CardVariant,
  type CardPadding,
  type CardRadius,
  type CardMediaAspect,
} from '../../shared/card';

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.card","name":"CardProps","stability":"stable","signature":"interface CardProps"} */
export interface CardProps {
  /** Visual variant (default: "default") */
  variant?: CardVariant;
  /** Inset padding (default: "md"). "none" bleeds media to the card edges. */
  padding?: CardPadding;
  /** Corner radius (default: "md") */
  radius?: CardRadius;
  /** Layout direction (default: "vertical"). "horizontal" places media at the inline-start. */
  orientation?: Orientation;
  /**
   * Aspect ratio for the `media` slot. Optional in vertical mode (defaults to
   * the media's intrinsic ratio). In horizontal mode it defaults to "16/9" so
   * thumbnails stay rhythmically consistent across list layouts.
   */
  mediaAspect?: CardMediaAspect;
  /**
   * Full-bleed media overlay mode. The media slot fills the whole card
   * (ignoring `padding`) and the header / body / footer stack at the
   * block-end on top of a gradient scrim with inverse text colors. Canonical
   * pattern for hero tiles, gallery cards, and marketing listings where the
   * image carries the eye and the caption is secondary.
   */
  mediaOverlay?: boolean;
  /** Make the whole card a navigation target via a stretched pseudo-link overlay. */
  clickable?: boolean;
  /** Href for the clickable overlay (validated via isSafeHref). Required when `clickable`. */
  href?: string;
  /** Screen-reader label for the clickable overlay. Defaults to `ariaLabel` or the card's heading. */
  linkLabel?: string;
  /**
   * Disable interactivity. Applies `aria-disabled` + `inert` + dimmed chrome.
   * Accepts a boolean or a reactive getter (`() => boolean`) — when a getter
   * is passed, Card wires an internal effect that tracks it.
   */
  disabled?: boolean | (() => boolean);
  /**
   * Mark the card as selected. Sets `aria-current="true"` (when clickable) +
   * primary-tinted chrome. Accepts a boolean or a reactive getter
   * (`() => boolean`) — when a getter is passed, Card wires an internal effect
   * so the card repaints without remounting.
   */
  selected?: boolean | (() => boolean);
  /**
   * Short uppercase label rendered above the heading in the header slot —
   * primary-colored, letter-spaced, semibold. Mirrors the `eyebrow` prop on
   * Hero / CTA sections. Used for category tags ("Engineering", "Product")
   * and editorial kickers. Auto-injected into the header slot when set.
   */
  eyebrow?: string;
  /** Fallback accessible name for the article (used when no heading is present in the header slot). */
  ariaLabel?: string;
  /** Explicit id of an element labeling this card (takes precedence over auto-detection). */
  ariaLabelledBy?: string;
  /** Anchor id on the `<article>` root. */
  id?: string;
}

// -- Helpers ------------------------------------------------------------------

function firstHeadingIn(
  root: DocumentFragment | HTMLElement | null
): HTMLElement | null {
  if (!root) return null;
  return root.querySelector('h1, h2, h3, h4, h5, h6');
}

function wrapSlot(
  name: string,
  className: string,
  tag: 'div' | 'header' | 'footer',
  fragment: DocumentFragment | null
): HTMLElement | null {
  if (!fragment) return null;
  // If the user projected a single element whose tag already matches our
  // target (e.g. `<footer data-slot="footer">`), reuse it instead of
  // wrapping — otherwise the flex container would wrap a block child and
  // lose all layout. `<template data-slot="...">` always falls through to
  // the wrapper since extractSlot unpacks its content, and a mismatched
  // tag (e.g. `<div data-slot="footer">`) is wrapped so the semantic tag
  // we advertise is preserved.
  const only =
    fragment.children.length === 1 && fragment.childNodes.length === 1
      ? fragment.firstElementChild
      : null;
  if (only && only.tagName.toLowerCase() === tag) {
    only.classList.add(className);
    captureSlot(only as HTMLElement, name);
    return only as HTMLElement;
  }
  const wrapper = document.createElement(tag);
  wrapper.classList.add(className);
  captureSlot(wrapper, name);
  wrapper.appendChild(fragment);
  return wrapper;
}

// -- Component ----------------------------------------------------------------

/**
 * Content container with named slots (`media`, `header`, default = body,
 * `footer`), five variants, orientation, and a pseudo-link pattern that
 * lets the whole card act as a navigation target without sacrificing
 * interactive children.
 *
 * @example
 * ```html
 * <Card variant="'elevated'" clickable="true" href="'/post/hello'">
 *   <img data-slot="media" src="/hero.jpg" alt="">
 *   <header data-slot="header">
 *     <Heading level="3">Hello world</Heading>
 *   </header>
 *   <Text>A short excerpt…</Text>
 *   <footer data-slot="footer">
 *     <Text color="'text-muted'" size="'sm'">3 min read</Text>
 *   </footer>
 * </Card>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.card","name":"Card","stability":"stable","signature":"(props?: CardProps) => { el: HTMLElement; destroy: () => void }"} */
export function Card(props: CardProps = {}): {
  el: HTMLElement;
  destroy: () => void;
} {
  const {
    variant: rawVariant = 'default',
    padding: rawPadding = 'md',
    radius: rawRadius = 'md',
    orientation: rawOrientation = 'vertical',
    mediaOverlay = false,
    clickable = false,
    href,
    linkLabel: rawLinkLabel,
    disabled = false,
    selected = false,
    eyebrow,
    ariaLabel: rawAriaLabel,
    ariaLabelledBy: rawAriaLabelledBy,
    id,
  } = props;

  // Whitespace-only labels would set an effectively empty accessible name
  // and silently bypass the heading fallback. Trim once and treat empty
  // strings as absent — same pattern as <Button>.
  const ariaLabel = rawAriaLabel?.trim() || undefined;
  const linkLabel = rawLinkLabel?.trim() || undefined;
  const ariaLabelledBy = rawAriaLabelledBy?.trim() || undefined;
  if (import.meta.env?.DEV) {
    if (rawAriaLabel != null && !ariaLabel) {
      console.warn(
        '[<Card>] `ariaLabel` was empty or whitespace-only; falling back to heading / ariaLabelledBy / linkLabel.'
      );
    }
    if (rawLinkLabel != null && !linkLabel) {
      console.warn(
        '[<Card>] `linkLabel` was empty or whitespace-only; falling back to heading / ariaLabelledBy / ariaLabel.'
      );
    }
    if (rawAriaLabelledBy != null && !ariaLabelledBy) {
      console.warn(
        '[<Card>] `ariaLabelledBy` was whitespace-only; falling back to heading / ariaLabel / linkLabel.'
      );
    }
  }

  // Destructure defaults first so undefined props skip validateEnum's warning path.
  const variant = validateEnum(
    'Card',
    'variant',
    rawVariant,
    CARD_VARIANTS,
    'default'
  );
  const padding = validateEnum(
    'Card',
    'padding',
    rawPadding,
    CARD_PADDINGS,
    'md'
  );
  const radius = validateEnum('Card', 'radius', rawRadius, CARD_RADII, 'md');
  const orientation = validateEnum(
    'Card',
    'orientation',
    rawOrientation,
    ORIENTATIONS,
    'vertical'
  );

  // Horizontal thumbnails need a predictable aspect ratio or lists get janky.
  const resolvedMediaAspect: CardMediaAspect | undefined =
    props.mediaAspect &&
    (CARD_MEDIA_ASPECTS as readonly string[]).includes(props.mediaAspect)
      ? props.mediaAspect
      : orientation === 'horizontal'
        ? '16/9'
        : undefined;

  if (import.meta.env?.DEV) {
    if (clickable && !href) {
      console.warn(
        '[<Card>] `clickable` requires `href`. The card will render without the stretched link overlay.'
      );
    }
    if (!clickable && href) {
      console.warn(
        "[<Card>] `href` is ignored when `clickable` is false. Set `clickable='true'` to activate the link overlay."
      );
    }
    if (
      props.mediaAspect &&
      !(CARD_MEDIA_ASPECTS as readonly string[]).includes(props.mediaAspect)
    ) {
      console.warn(
        `[<Card>] Invalid mediaAspect: "${props.mediaAspect}". Expected one of: ${CARD_MEDIA_ASPECTS.join(', ')}.`
      );
    }
    // Runtime guard for the site builder's untyped prop bag — TS consumers
    // can't reach this, but JSON-driven rendering can.
    if (typeof (props as { onClick?: unknown }).onClick === 'function') {
      console.warn(
        "[<Card>] `onClick` is not supported in V0.1. Use `clickable='true'` + `href` for navigation, or nest a <Button onClick=...> inside the footer slot. A first-class onClick card lands in V0.2."
      );
    }
  }

  const trimmedHref = typeof href === 'string' ? href.trim() : href;
  const safeHref =
    clickable && isSafeHref(trimmedHref) ? (trimmedHref as string) : null;

  if (import.meta.env?.DEV && clickable && href && !safeHref) {
    if (typeof trimmedHref !== 'string') {
      console.warn(
        `[<Card>] Invalid href: expected a string, got ${typeof trimmedHref}; the card will not be clickable.`
      );
    } else if (!trimmedHref) {
      console.warn(
        `[<Card>] \`href\` was empty or whitespace-only; the card will not be clickable.`
      );
    } else {
      console.warn(
        `[<Card>] Unsafe href rejected: "${trimmedHref}". Only http(s), mailto, tel, fragment-only (#...), query-only (?...), protocol-relative (//host/...), and relative URLs (/..., ./..., ../...) are allowed.`
      );
    }
  }

  const disposers: Array<() => void> = [];

  // Capture projected children before any inner components render — mirrors
  // the Navbar/section-template pattern. Named nodes are re-homed into slot
  // wrappers below; anything left in the fragment becomes the default body.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  const article = document.createElement('article');
  article.classList.add('ui-card');
  article.dataset.variant = variant;
  article.dataset.padding = padding;
  article.dataset.radius = radius;
  article.dataset.orientation = orientation;
  if (clickable && safeHref) article.dataset.clickable = 'true';
  if (mediaOverlay) article.dataset.mediaOverlay = 'true';
  if (id) article.id = id;

  // Reactive `selected` + `disabled`: follow Button's pattern — accept a
  // boolean or a `() => boolean` getter. A function triggers an effect;
  // a literal bakes in once.
  const readDisabled = () =>
    typeof disabled === 'function' ? disabled() : disabled;
  const readSelected = () =>
    typeof selected === 'function' ? selected() : selected;
  const isReactive =
    typeof disabled === 'function' || typeof selected === 'function';

  const applyState = () => {
    const isDisabled = readDisabled();
    const isSelected = readSelected();

    if (isDisabled) {
      article.dataset.disabled = 'true';
      article.setAttribute('aria-disabled', 'true');
      // `inert` blocks focus, clicks, and AT on every descendant.
      article.setAttribute('inert', '');
    } else {
      delete article.dataset.disabled;
      article.removeAttribute('aria-disabled');
      article.removeAttribute('inert');
    }

    if (isSelected) {
      article.dataset.selected = 'true';
    } else {
      delete article.dataset.selected;
    }

    // aria-current only has meaning in a navigation context, which disabled
    // removes — keep the existing (non-reactive) gate on clickable && safeHref.
    if (isSelected && clickable && safeHref && !isDisabled) {
      article.setAttribute('aria-current', 'true');
    } else {
      article.removeAttribute('aria-current');
    }
  };

  if (isReactive) {
    disposers.push(effect(applyState));
  } else {
    applyState();
  }

  // An element can't @container-query itself, so layout lives on a child.
  // See card.scss for the chrome/query-container split.
  const layout = document.createElement('div');
  layout.classList.add('ui-card-layout');
  captureSlot(layout, 'default');
  article.appendChild(layout);

  // Slots — order is significant: media comes first so it can bleed when
  // padding=none, then header/body/footer.
  const mediaFragment = extractSlot(childFragment, 'media');
  const mediaWrapper = wrapSlot('media', 'ui-card-media', 'div', mediaFragment);
  if (mediaWrapper && resolvedMediaAspect) {
    mediaWrapper.dataset.aspect = resolvedMediaAspect;
  }
  if (mediaWrapper) layout.appendChild(mediaWrapper);

  const headerFragment = extractSlot(childFragment, 'header');
  let headerWrapper = wrapSlot(
    'header',
    'ui-card-header',
    'header',
    headerFragment
  );

  // If no header slot was projected, create one so the eyebrow has a home.
  // Mirrors the Hero / CTA section eyebrow pattern.
  if (typeof eyebrow === 'string' && eyebrow.trim().length > 0) {
    const eyebrowEl = document.createElement('span');
    eyebrowEl.classList.add('ui-card-eyebrow');
    eyebrowEl.textContent = eyebrow.trim();
    if (!headerWrapper) {
      headerWrapper = document.createElement('header');
      headerWrapper.classList.add('ui-card-header');
      captureSlot(headerWrapper, 'header');
    }
    headerWrapper.prepend(eyebrowEl);
  }

  if (headerWrapper) layout.appendChild(headerWrapper);

  // Extract footer BEFORE the body collapse — otherwise the body scoop below
  // would swallow footer nodes along with the default content.
  const footerFragment = extractSlot(childFragment, 'footer');
  const footerWrapper = wrapSlot(
    'footer',
    'ui-card-footer',
    'footer',
    footerFragment
  );

  // Skip the wrapper when empty so media+footer-only cards don't carry a
  // vestigial element.
  const remainingHasContent =
    childFragment.childNodes.length > 0 &&
    Array.from(childFragment.childNodes).some(
      n =>
        n.nodeType !== Node.TEXT_NODE || (n.textContent ?? '').trim().length > 0
    );
  if (remainingHasContent) {
    const body = document.createElement('div');
    body.classList.add('ui-card-body');
    body.appendChild(childFragment);
    layout.appendChild(body);
  }

  if (footerWrapper) layout.appendChild(footerWrapper);

  // Overlay mode collapses header/body/footer into one caption group so
  // the scrim, inverse text, and block-end anchoring share a positioning
  // context. Media stays at z-index 0.
  if (mediaOverlay) {
    const caption = document.createElement('div');
    caption.classList.add('ui-card-caption');
    const nodesToMove = Array.from(layout.children).filter(
      c =>
        c.classList.contains('ui-card-header') ||
        c.classList.contains('ui-card-body') ||
        c.classList.contains('ui-card-footer')
    );
    for (const node of nodesToMove) caption.appendChild(node);
    // Only add the caption if it actually has content — an image-only card
    // with `mediaOverlay` is still a valid configuration.
    if (caption.children.length > 0) layout.appendChild(caption);
  }

  // Accessible name fallback chain:
  //   ariaLabelledBy > clickable heading (auto-id) > heading (auto-id)
  //   > ariaLabel > linkLabel > DEV warning
  // Non-clickable cards with headings also get aria-labelledby so screen
  // readers announce "article, <heading text>" instead of bare "article".
  const heading = firstHeadingIn(headerWrapper);
  if (ariaLabelledBy) {
    article.setAttribute('aria-labelledby', ariaLabelledBy);
  } else if (clickable && safeHref) {
    if (heading) {
      if (!heading.id) heading.id = generateSectionHeadingId('card', id);
      article.setAttribute('aria-labelledby', heading.id);
    } else if (ariaLabel) {
      article.setAttribute('aria-label', ariaLabel);
    } else if (linkLabel) {
      article.setAttribute('aria-label', linkLabel);
    } else if (import.meta.env?.DEV) {
      console.warn(
        '[<Card>] Clickable card has no accessible name. Add a heading in the header slot, or pass `ariaLabel` / `ariaLabelledBy`.'
      );
    }
  } else if (heading) {
    if (!heading.id) heading.id = generateSectionHeadingId('card', id);
    article.setAttribute('aria-labelledby', heading.id);
  } else if (ariaLabel) {
    article.setAttribute('aria-label', ariaLabel);
  }

  // Pseudo-link overlay — absolute anchor at z-index 1 covers the card for
  // hit-testing. Interactive descendants (buttons/inner links) are raised
  // above it via a :is() rule in card.scss so they stay clickable.
  if (clickable && safeHref) {
    const overlay = document.createElement('a');
    overlay.classList.add('ui-card-link');
    overlay.href = safeHref;
    overlay.setAttribute('data-router-link', '');
    overlay.setAttribute('data-prefetch', 'none');
    disposers.push(() => cleanupRouterDirectives(overlay));
    if (linkLabel) {
      overlay.setAttribute('aria-label', linkLabel);
    } else if (ariaLabelledBy) {
      // Honour the explicit override — keeps article + overlay names in sync.
      overlay.setAttribute('aria-labelledby', ariaLabelledBy);
    } else if (heading) {
      // Reference the heading id so the link name stays in sync with reactive
      // heading text — snapshotting textContent would freeze a stale name.
      if (!heading.id) heading.id = generateSectionHeadingId('card', id);
      overlay.setAttribute('aria-labelledby', heading.id);
    } else if (ariaLabel) {
      overlay.setAttribute('aria-label', ariaLabel);
    } else {
      // Last-resort visually-hidden label so the link always has an
      // accessible name even when heading and labels are absent.
      const sr = document.createElement('span');
      sr.classList.add('ui-card-link-label');
      sr.textContent = 'Open';
      overlay.appendChild(sr);
    }
    article.appendChild(overlay);
  }

  // Interactive-by-content: a non-clickable card that contains a focusable
  // descendant (button, inner link, form control) still participates in the
  // hover/focus-within lift. Tagged at mount so the SCSS can rely on a plain
  // attribute selector rather than `:has()` inside `:where()` (which has
  // uneven browser behaviour today).
  if (!article.dataset.clickable) {
    const focusable = article.querySelector(
      'a, button, input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])'
    );
    if (focusable) article.dataset.interactive = 'true';
  }

  return {
    el: article,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<Card>] disposer threw:', err);
          }
        }
      }
      disposers.length = 0;
      article.replaceChildren();
    },
  };
}
