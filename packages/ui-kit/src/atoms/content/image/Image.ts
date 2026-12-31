/** @codex
{
  "id": "pithy.ui-kit.image",
  "title": "<Image> Content Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../../../shared/slots';
import { effect } from '@pithyjs/signals';
import type { ReactiveText } from '../../../shared/clickable';
import {
  IMAGE_FIT_VALUES,
  IMAGE_LOADING_VALUES,
  IMAGE_DECODING_VALUES,
  IMAGE_FETCH_PRIORITY_VALUES,
  IMAGE_SIZING_VALUES,
  ASPECT_RATIO_PRESETS,
  type ImageFit,
  type ImageLoading,
  type ImageDecoding,
  type ImageFetchPriority,
  type ImageSizing,
} from '../../../shared/image';
import { RADIUS_LEVELS, type RadiusLevel } from '@pithyjs/design-system/radius';

// -- Source descriptor for multi-format/responsive images ---------------------

/** @codexApi {"parent":"pithy.ui-kit.image","name":"ImageSource","stability":"stable","signature":"interface ImageSource"} */
/**
 * A single `<source>` entry for `<picture>` multi-format rendering.
 * Each source must have at least one of `src` or `srcset`.
 *
 * Note: the root-level `ImageProps.src` is always required for the fallback
 * `<img>` element. These sources only add `<source>` alternatives inside
 * `<picture>` — they do not replace the root `src`.
 */
export interface ImageSource {
  /** Image URL — required if `srcset` is not provided */
  src?: string;
  /** MIME type (e.g. "image/avif", "image/webp") */
  type?: string;
  /** Media condition (e.g. "(min-width: 768px)") */
  media?: string;
  /** Srcset descriptor (e.g. "img.avif 1x, img.avif 2x" or "img-400.avif 400w") */
  srcset?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.image","name":"ImageProps","stability":"stable","signature":"interface ImageProps"} */
export interface ImageProps {
  /** Image source URL — static string or signal/computed accessor. Required. */
  src: ReactiveText;
  /** Alt text for accessibility — static or signal. REQUIRED. Use "" only for purely decorative images. */
  alt: ReactiveText;
  /** Intrinsic width in pixels — prevents layout shift (CLS) */
  width?: number;
  /** Intrinsic height in pixels — prevents layout shift (CLS) */
  height?: number;
  /** Loading strategy (default: "lazy") */
  loading?: ImageLoading;
  /** Decoding strategy (default: "async") */
  decoding?: ImageDecoding;
  /** Fetch priority hint — use "high" for LCP images (default: "auto") */
  fetchPriority?: ImageFetchPriority;
  /** Aspect ratio — preset string ("16/9") or custom CSS value ("4 / 3") */
  aspectRatio?: string;
  /** Object-fit — how the image fills its container (default: "cover") */
  fit?: ImageFit;
  /** Width behaviour — "auto" (intrinsic, capped at 100%) or "fill" (100% of container). Default: "auto". */
  sizing?: ImageSizing;
  /** Responsive sizes attribute (e.g. "(max-width: 600px) 100vw, 50vw") */
  sizes?: string;
  /** Srcset for responsive resolution switching (e.g. "img-400.jpg 400w, img-800.jpg 800w") */
  srcset?: string;
  /** Additional <source> elements for <picture> — enables AVIF/WebP with fallback */
  sources?: ImageSource[];
  /** Border radius — design system RadiusLevel or true for "md" (default: none) */
  rounded?: boolean | RadiusLevel;
}

/**
 * Accessible, optimized image component.
 *
 * Mobile-first with lazy loading and async decoding by default.
 * Enforces `alt` text for accessibility. Use `width`/`height` to eliminate
 * layout shift (CLS = 0). Supports `<picture>` with multiple `<source>`
 * elements for format negotiation (AVIF, WebP, fallback).
 *
 * @example
 * ```html
 * <Image src="'/photo.jpg'" alt="'A sunset'" width="800" height="600" />
 * <Image src="'/hero.jpg'" alt="'Hero'" aspectRatio="'16/9'" fit="'cover'" loading="'eager'" fetchPriority="'high'" />
 * <Image src="'/avatar.jpg'" alt="'User'" width="100" height="100" rounded="'xl'" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.image","name":"Image","stability":"stable","signature":"(props: ImageProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Image(props: ImageProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const {
    src: srcProp,
    alt: altProp,
    width,
    height,
    loading: rawLoading = 'lazy',
    decoding: rawDecoding = 'async',
    fetchPriority: rawFetchPriority = 'auto',
    aspectRatio: rawAspectRatio,
    fit: rawFit = 'cover',
    sizing: rawSizing = 'auto',
    sizes,
    srcset,
    sources,
    rounded,
  } = props;

  const isSrcFn = typeof srcProp === 'function';
  const isAltFn = typeof altProp === 'function';
  const readSrc = (): string | undefined =>
    isSrcFn
      ? (srcProp as () => string | undefined)()
      : (srcProp as string | undefined);
  const readAlt = (): string | undefined =>
    isAltFn
      ? (altProp as () => string | undefined)()
      : (altProp as string | undefined);
  const staticSrc = isSrcFn ? undefined : readSrc();
  const staticAlt = isAltFn ? undefined : readAlt();

  // -- Validation -----------------------------------------------------------

  const hasSrc = typeof staticSrc === 'string' && staticSrc.trim().length > 0;
  // Whitespace-only alt is treated as missing (warned in DEV); intentionally
  // empty alt ("") is allowed and marks the image as decorative.
  const isValidAlt = (v: unknown): v is string =>
    typeof v === 'string' && (v === '' || v.trim().length > 0);
  const hasAlt = isValidAlt(staticAlt);
  const validLoading = (IMAGE_LOADING_VALUES as readonly string[]).includes(
    rawLoading
  );
  const validDecoding = (IMAGE_DECODING_VALUES as readonly string[]).includes(
    rawDecoding
  );
  const validFetchPriority = (
    IMAGE_FETCH_PRIORITY_VALUES as readonly string[]
  ).includes(rawFetchPriority);
  const validFit = (IMAGE_FIT_VALUES as readonly string[]).includes(rawFit);
  const sizing = (IMAGE_SIZING_VALUES as readonly string[]).includes(rawSizing)
    ? rawSizing
    : 'auto';

  // Sanitize width/height: must be finite positive integers (at least 1px)
  const validWidth =
    width != null && Number.isFinite(width) && width > 0
      ? Math.max(1, Math.round(width))
      : undefined;
  const validHeight =
    height != null && Number.isFinite(height) && height > 0
      ? Math.max(1, Math.round(height))
      : undefined;

  // Validate rounded prop
  const validRounded =
    rounded === true
      ? 'md'
      : typeof rounded === 'string' &&
          (RADIUS_LEVELS as readonly string[]).includes(rounded)
        ? rounded
        : undefined;

  if (import.meta.env?.DEV) {
    if (!isSrcFn && !hasSrc) {
      console.warn(
        `[<Image>] Missing or empty "src" prop. An image source is required.`
      );
    }
    if (!isAltFn && !hasAlt) {
      console.warn(
        `[<Image>] Missing "alt" prop. All images MUST have alt text for accessibility. Use alt="" only for purely decorative images.`
      );
    }
    if (!validLoading) {
      const valid = IMAGE_LOADING_VALUES.join(', ');
      console.warn(
        `[<Image>] Invalid loading: "${rawLoading}". Expected one of: ${valid}. Falling back to "lazy".`
      );
    }
    if (!validDecoding) {
      const valid = IMAGE_DECODING_VALUES.join(', ');
      console.warn(
        `[<Image>] Invalid decoding: "${rawDecoding}". Expected one of: ${valid}. Falling back to "async".`
      );
    }
    if (!validFetchPriority) {
      const valid = IMAGE_FETCH_PRIORITY_VALUES.join(', ');
      console.warn(
        `[<Image>] Invalid fetchPriority: "${rawFetchPriority}". Expected one of: ${valid}. Falling back to "auto".`
      );
    }
    if (!validFit) {
      const valid = IMAGE_FIT_VALUES.join(', ');
      console.warn(
        `[<Image>] Invalid fit: "${rawFit}". Expected one of: ${valid}. Falling back to "cover".`
      );
    }
    if (rawLoading === 'lazy' && rawFetchPriority === 'high') {
      console.warn(
        `[<Image>] loading="lazy" with fetchPriority="high" is contradictory. For LCP images, use loading="eager" with fetchPriority="high".`
      );
    }
    if (width == null || height == null) {
      console.warn(
        `[<Image>] Missing width/height. Provide both to prevent layout shift (CLS). The browser needs intrinsic dimensions to reserve space before the image loads.`
      );
    }
    if (width != null && (!Number.isFinite(width) || width <= 0)) {
      console.warn(
        `[<Image>] Invalid width: ${width}. Expected a finite positive number. Ignoring.`
      );
    }
    if (height != null && (!Number.isFinite(height) || height <= 0)) {
      console.warn(
        `[<Image>] Invalid height: ${height}. Expected a finite positive number. Ignoring.`
      );
    }
    if (
      rounded != null &&
      rounded !== true &&
      rounded !== false &&
      !validRounded
    ) {
      const valid = RADIUS_LEVELS.join(', ');
      console.warn(
        `[<Image>] Invalid rounded: "${rounded}". Expected true or one of: ${valid}. Ignoring.`
      );
    }
    if (sources != null && !Array.isArray(sources)) {
      console.warn(
        `[<Image>] Invalid "sources" prop: expected an array of ImageSource objects. Falling back to plain <img>.`
      );
    }
    if (
      Array.isArray(sources) &&
      sources.some(
        s =>
          s == null ||
          typeof s !== 'object' ||
          ((typeof s.src !== 'string' || s.src.trim().length === 0) &&
            (typeof s.srcset !== 'string' || s.srcset.trim().length === 0))
      )
    ) {
      console.warn(
        `[<Image>] Some entries in "sources" are invalid: each source must be an object with a non-empty "src" or "srcset" string.`
      );
    }
  }

  const loading = validLoading ? rawLoading : 'lazy';
  const decoding = validDecoding ? rawDecoding : 'async';
  const fetchPriority = validFetchPriority ? rawFetchPriority : 'auto';
  const fit = validFit ? rawFit : 'cover';

  // Resolve aspect ratio (preset or custom CSS value)
  const aspectRatio = rawAspectRatio
    ? ASPECT_RATIO_PRESETS[rawAspectRatio] || rawAspectRatio
    : undefined;

  // -- Determine rendering mode: <picture> or plain <img> -------------------

  const usePicture = Array.isArray(sources) && sources.length > 0;

  // -- Build wrapper element ------------------------------------------------

  const el = document.createElement('div');
  el.classList.add('ui-image');

  if (sizing === 'fill') {
    el.dataset.sizing = 'fill';
  }

  // Aspect ratio container
  if (aspectRatio) {
    el.style.aspectRatio = aspectRatio;
    el.classList.add('ui-image-aspect-ratio');
  }

  // Rounded corners — maps to design system u-radius-* utilities
  if (validRounded) {
    el.classList.add(`u-radius-${validRounded}`);
  }

  // Width/height on wrapper to reserve space (CLS prevention)
  if (validWidth != null && !aspectRatio) {
    el.style.maxInlineSize = `${validWidth}px`;
  }

  // -- Build image content or empty placeholder -----------------------------

  // Applied separately so buildImageContent doesn't subscribe its caller to alt.
  const applyAlt = (target: HTMLImageElement, value: string | undefined) => {
    if (isValidAlt(value)) {
      target.alt = value;
      if (value === '') target.setAttribute('role', 'none');
      else target.removeAttribute('role');
    } else {
      target.removeAttribute('alt');
      target.removeAttribute('role');
    }
  };

  const buildImageContent = (
    src: string
  ): { root: HTMLElement; img: HTMLImageElement } => {
    const newImg = document.createElement('img');
    newImg.classList.add('ui-image-img');
    // Before `src`: a clone gets its attributes in this order, and would start
    // the download before it is lazy.
    newImg.loading = loading;
    newImg.decoding = decoding;

    if (fetchPriority !== 'auto') {
      newImg.setAttribute('fetchpriority', fetchPriority);
    }
    if (validWidth != null) newImg.width = validWidth;
    if (validHeight != null) newImg.height = validHeight;
    if (fit) newImg.style.objectFit = fit;

    if (typeof sizes === 'string') {
      const trimmedSizes = sizes.trim();
      if (trimmedSizes.length > 0) newImg.sizes = trimmedSizes;
    }
    if (typeof srcset === 'string') {
      const trimmedSrcset = srcset.trim();
      if (trimmedSrcset.length > 0) newImg.srcset = trimmedSrcset;
    }
    newImg.src = src;

    const pictureSources = usePicture ? sources : [];
    if (pictureSources.length === 0) return { root: newImg, img: newImg };

    const picture = document.createElement('picture');
    picture.classList.add('ui-image-picture');
    for (const source of pictureSources) {
      const trimmedSrc =
        typeof source?.src === 'string' ? source.src.trim() : '';
      const trimmedSrcset =
        typeof source?.srcset === 'string' ? source.srcset.trim() : '';
      if (
        source == null ||
        typeof source !== 'object' ||
        (!trimmedSrc && !trimmedSrcset)
      ) {
        continue;
      }
      const sourceEl = document.createElement('source');
      sourceEl.srcset = trimmedSrcset || trimmedSrc;
      if (typeof source.type === 'string') {
        const trimmedType = source.type.trim();
        if (trimmedType) sourceEl.type = trimmedType;
      }
      if (typeof source.media === 'string') {
        const trimmedMedia = source.media.trim();
        if (trimmedMedia) sourceEl.media = trimmedMedia;
      }
      if (typeof sizes === 'string') {
        const trimmedSizes = sizes.trim();
        if (trimmedSizes.length > 0) sourceEl.sizes = trimmedSizes;
      }
      picture.appendChild(sourceEl);
    }
    if (picture.childElementCount === 0) return { root: newImg, img: newImg };
    picture.appendChild(newImg);
    return { root: picture, img: newImg };
  };

  let img: HTMLImageElement | undefined;
  let contentRoot: HTMLElement | undefined;
  if (hasSrc) {
    const built = buildImageContent(staticSrc.trim());
    contentRoot = built.root;
    img = built.img;
    if (!isAltFn) applyAlt(img, staticAlt);
    el.appendChild(contentRoot);
  } else {
    // No valid src — render an empty placeholder to avoid a spurious
    // network request (setting img.src="" resolves to the document URL).
    el.classList.add('ui-image-empty');
  }

  // Content projection (for overlay content like captions). Anchored after the
  // image so reactive remounts can insertBefore() to preserve DOM order.
  const { el: childFragment, destroy } = renderChildren();
  captureSlot(el, 'default');
  const childAnchor = document.createComment('');
  el.appendChild(childAnchor);
  el.appendChild(childFragment);

  // Reactive src — handles empty ↔ non-empty transitions by mounting/unmounting
  // the <img>/<picture>. Static-string src never changes, so we skip the effect.
  const cleanupSrcEffect = isSrcFn
    ? effect(() => {
        const next = readSrc();
        const trimmed = typeof next === 'string' ? next.trim() : '';
        if (trimmed.length > 0) {
          if (img) {
            img.src = trimmed;
          } else {
            const built = buildImageContent(trimmed);
            contentRoot = built.root;
            img = built.img;
            applyAlt(img, isAltFn ? readAlt() : staticAlt);
            el.classList.remove('ui-image-empty');
            el.insertBefore(contentRoot, childAnchor);
          }
        } else if (contentRoot) {
          contentRoot.remove();
          contentRoot = undefined;
          img = undefined;
          el.classList.add('ui-image-empty');
        }
      })
    : undefined;
  const cleanupAltEffect = isAltFn
    ? effect(() => {
        const next = readAlt();
        if (img) applyAlt(img, next);
      })
    : undefined;

  return {
    el,
    destroy: () => {
      cleanupSrcEffect?.();
      cleanupAltEffect?.();
      destroy();
      el.replaceChildren();
    },
  };
}
