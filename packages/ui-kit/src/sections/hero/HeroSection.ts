/** @codex
{
  "id": "pithy.ui-kit.hero-section",
  "title": "<HeroSection> Section Template",
  "category": "feature"
}
*/

import { captureChildren } from '@pithyjs/core';
import type { SpacingSize } from '@pithyjs/design-system';
import { Heading } from '../../atoms/content/heading/Heading';
import { Text } from '../../atoms/content/text/Text';
import { Image } from '../../atoms/content/image/Image';
import { PY_CLASS } from '../../shared/common';
import { captureSlot, unwrapSlot } from '../../shared/slots';
import {
  clampHeadingLevel,
  validateSpacing,
  applyContainment,
  generateSectionHeadingId,
} from '../../shared/section';
import {
  bindReactive,
  readReactive,
  hasReactive,
  type ReactiveText,
} from '../../shared/clickable';
import { observeEntrance } from '../entrance';

const HERO_VARIANTS = ['centered', 'split'] as const;
type HeroVariant = (typeof HERO_VARIANTS)[number];

interface HeroSectionBaseProps {
  /** Layout variant (default: "centered") */
  variant?: HeroVariant;
  /** Small label above heading (e.g. "NEW", "INTRODUCING") */
  eyebrow?: ReactiveText;
  /** Primary heading text */
  heading: ReactiveText;
  /** Heading level for semantic correctness (default: 1) */
  headingLevel?: number;
  /** Subheading / description text */
  subheading?: ReactiveText;
  /** Vertical padding (default: "xl") */
  spacing?: SpacingSize;
  /** Optional anchor id */
  id?: string;
}

interface HeroSectionWithImage extends HeroSectionBaseProps {
  /** Image source for split variant */
  imageSrc: ReactiveText;
  /** Image alt text — required when imageSrc is provided */
  imageAlt: ReactiveText;
  /** Image width for CLS prevention */
  imageWidth?: number;
  /** Image height for CLS prevention */
  imageHeight?: number;
}

interface HeroSectionWithoutImage extends HeroSectionBaseProps {
  imageSrc?: undefined;
  imageAlt?: undefined;
  imageWidth?: undefined;
  imageHeight?: undefined;
}

/** @codexApi {"parent":"pithy.ui-kit.hero-section","name":"HeroSectionProps","stability":"stable","signature":"interface HeroSectionProps"} */
export type HeroSectionProps = HeroSectionWithImage | HeroSectionWithoutImage;

/**
 * Hero section with heading, subtext, and CTA area.
 *
 * Two variants: "centered" (stacked, text-centered) and "split"
 * (image + text side by side). Children are projected into the
 * actions area for CTA buttons.
 *
 * @example
 * ```html
 * <HeroSection heading="'Welcome'" subheading="'Build faster'">
 *   <Button color="'primary'">Get Started</Button>
 * </HeroSection>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.hero-section","name":"HeroSection","stability":"stable","signature":"(props: HeroSectionProps) => { el: HTMLElement; destroy: () => void }"} */
export function HeroSection({
  variant: rawVariant = 'centered',
  eyebrow,
  heading,
  headingLevel: rawLevel = 1,
  subheading,
  imageSrc,
  imageAlt,
  imageWidth,
  imageHeight,
  spacing: rawSpacing = 'xl',
  id,
}: HeroSectionProps): { el: HTMLElement; destroy: () => void } {
  const validVariant = (HERO_VARIANTS as readonly string[]).includes(
    rawVariant
  );
  const resolvedImageSrc = readReactive(imageSrc);
  const resolvedImageAlt = readReactive(imageAlt);

  if (import.meta.env?.DEV) {
    if (!validVariant) {
      console.warn(
        `[<HeroSection>] Invalid variant: "${rawVariant}". Expected "centered" or "split". Falling back to "centered".`
      );
    }
    // `''` marks the image decorative.
    if (
      resolvedImageSrc &&
      resolvedImageAlt !== '' &&
      !String(resolvedImageAlt ?? '').trim()
    ) {
      console.warn(
        `[<HeroSection>] imageSrc provided without imageAlt. Images must have alt text for accessibility.`
      );
    }
    if (resolvedImageSrc && rawVariant !== 'split') {
      console.warn(
        `[<HeroSection>] imageSrc is only rendered in the "split" variant. Current variant: "${rawVariant}".`
      );
    }
  }

  const variant = validVariant ? rawVariant : 'centered';
  const spacing = validateSpacing('HeroSection', rawSpacing, 'xl');
  const level = clampHeadingLevel(rawLevel);
  const disposers: Array<() => void> = [];

  // Capture projected children FIRST and clear context so inner component
  // calls (Heading, Text, Image) don't consume our children.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  // Root section element
  const section = document.createElement('section');
  section.classList.add('ui-section', 'ui-hero', PY_CLASS[spacing]);
  if (id) section.id = id;

  // Inner container with containment
  const container = document.createElement('div');
  applyContainment(container);
  section.appendChild(container);

  // Create heading via Heading() component — link to section via aria-labelledby
  const headingId = generateSectionHeadingId('hero', id);
  const headingComp = Heading({
    level,
    align: variant === 'centered' ? 'center' : undefined,
    text: heading,
  });
  const headingEl = headingComp.el as HTMLElement;
  headingEl.id = headingId;
  section.setAttribute('aria-labelledby', headingId);
  disposers.push(headingComp.destroy);

  // Create subheading via Text() component
  let subheadingComp:
    | { el: HTMLElement | DocumentFragment; destroy: () => void }
    | undefined;
  if (subheading) {
    subheadingComp = Text({
      size: 'xl',
      color: 'text-muted',
      align: variant === 'centered' ? 'center' : undefined,
      text: subheading,
    });
    disposers.push(subheadingComp.destroy);
  }

  // Text block groups eyebrow + heading + subheading (Close Friends spacing via SCSS)
  const textBlock = document.createElement('div');
  textBlock.classList.add('ui-hero-text-block');

  // Eyebrow label
  // Optional reactive fields are live-patched, not re-rendered: clearing one to ""
  // empties the text but leaves the element (and its ~12px flex-gap slot) in place.
  // Accepted over hide-on-empty — studio edits are transient and the slot is negligible.
  if (eyebrow) {
    const eyebrowEl = document.createElement('span');
    eyebrowEl.classList.add('ui-section-eyebrow');
    const eyebrowText = eyebrowEl.appendChild(document.createTextNode(''));
    disposers.push(
      bindReactive(hasReactive(eyebrow), () => {
        eyebrowText.nodeValue = readReactive(eyebrow) ?? '';
      })
    );
    textBlock.appendChild(eyebrowEl);
  }

  textBlock.appendChild(headingComp.el);
  if (subheadingComp) textBlock.appendChild(subheadingComp.el);

  // Actions area
  const actionsArea = document.createElement('div');
  actionsArea.classList.add('ui-hero-actions');
  captureSlot(actionsArea, 'actions');
  actionsArea.appendChild(unwrapSlot(childFragment, 'actions'));

  if (variant === 'split') {
    // Split layout: content + image side by side
    container.classList.add('ui-hero-content');
    container.setAttribute('data-variant', 'split');

    // Content side
    const contentSide = document.createElement('div');
    contentSide.classList.add('ui-hero-text-side');
    contentSide.appendChild(textBlock);
    contentSide.appendChild(actionsArea);
    container.appendChild(contentSide);

    // Image side
    if (imageSrc && (typeof imageSrc === 'function' || resolvedImageSrc)) {
      const imageComp = Image({
        src: imageSrc,
        alt: imageAlt,
        width: imageWidth,
        height: imageHeight,
        loading: 'eager',
        rounded: 'md',
      });
      disposers.push(imageComp.destroy);

      const imageSide = document.createElement('div');
      imageSide.classList.add('ui-hero-image-side');
      imageSide.appendChild(imageComp.el);
      container.appendChild(imageSide);
    }
  } else {
    // Centered variant (default)
    container.classList.add('ui-hero-content');
    container.setAttribute('data-variant', 'centered');
    container.appendChild(textBlock);
    container.appendChild(actionsArea);
  }

  // Entrance animation
  disposers.push(observeEntrance(section));

  return {
    el: section,
    destroy: () => {
      for (const dispose of disposers) dispose();
      section.replaceChildren();
    },
  };
}
