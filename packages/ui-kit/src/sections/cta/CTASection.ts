/** @codex
{
  "id": "pithy.ui-kit.cta-section",
  "title": "<CTASection> Section Template",
  "category": "feature"
}
*/

import { captureChildren } from '@pithyjs/core';
import type { SpacingSize } from '@pithyjs/design-system';
import { Heading } from '../../atoms/content/heading/Heading';
import { Text } from '../../atoms/content/text/Text';
import { PY_CLASS } from '../../shared/common';
import { captureSlot, unwrapSlot } from '../../shared/slots';
import { SEMANTIC_COLORS, type SemanticColor } from '../../shared/types';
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

const CTA_VARIANTS = ['centered', 'inline'] as const;
type CTAVariant = (typeof CTA_VARIANTS)[number];

/** @codexApi {"parent":"pithy.ui-kit.cta-section","name":"CTASectionProps","stability":"stable","signature":"interface CTASectionProps"} */
export interface CTASectionProps {
  /** Small label above heading (e.g. "LIMITED TIME", "NEW") */
  eyebrow?: ReactiveText;
  /** CTA heading text */
  heading: ReactiveText;
  /** Heading level (default: 2) */
  headingLevel?: number;
  /** Supporting description */
  description?: ReactiveText;
  /** Color scheme for theming (default: "primary") */
  color?: SemanticColor;
  /** Layout variant (default: "centered") */
  variant?: CTAVariant;
  /** Vertical padding (default: "lg") */
  spacing?: SpacingSize;
  /** Optional anchor id */
  id?: string;
}

/**
 * Call-to-action banner section with heading, description, and action buttons.
 *
 * Two variants: "centered" (stacked, text-centered) and "inline"
 * (text and buttons side by side). Color prop sets a `data-color`
 * attribute for theming. Children projected as CTA buttons.
 *
 * @example
 * ```html
 * <CTASection heading="'Ready to start?'" description="'Join thousands of developers'">
 *   <Button color="'primary'">Sign Up Free</Button>
 * </CTASection>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.cta-section","name":"CTASection","stability":"stable","signature":"(props: CTASectionProps) => { el: HTMLElement; destroy: () => void }"} */
export function CTASection({
  eyebrow,
  heading,
  headingLevel: rawLevel = 2,
  description,
  color: rawColor = 'primary',
  variant: rawVariant = 'centered',
  spacing: rawSpacing = 'lg',
  id,
}: CTASectionProps): { el: HTMLElement; destroy: () => void } {
  const validVariant = (CTA_VARIANTS as readonly string[]).includes(rawVariant);
  const validColor = (SEMANTIC_COLORS as readonly string[]).includes(rawColor);

  if (import.meta.env?.DEV) {
    if (!validVariant) {
      console.warn(
        `[<CTASection>] Invalid variant: "${rawVariant}". Expected "centered" or "inline". Falling back to "centered".`
      );
    }
    if (!validColor) {
      const valid = SEMANTIC_COLORS.join(', ');
      console.warn(
        `[<CTASection>] Invalid color: "${rawColor}". Expected one of: ${valid}. Falling back to "primary".`
      );
    }
  }

  const variant = validVariant ? rawVariant : 'centered';
  const color = validColor ? rawColor : 'primary';
  const spacing = validateSpacing('CTASection', rawSpacing);
  const level = clampHeadingLevel(rawLevel);
  const disposers: Array<() => void> = [];

  // Capture projected children FIRST and clear context.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  // Root section element
  const section = document.createElement('section');
  section.classList.add('ui-section', 'ui-cta', PY_CLASS[spacing]);
  section.setAttribute('data-color', color);
  if (id) section.id = id;

  // Inner container with containment
  const container = document.createElement('div');
  applyContainment(container);
  section.appendChild(container);

  // Create heading — link to section via aria-labelledby
  const headingId = generateSectionHeadingId('cta', id);
  const headingComp = Heading({
    level,
    align: variant === 'centered' ? 'center' : undefined,
    text: heading,
  });
  const headingEl = headingComp.el as HTMLElement;
  headingEl.id = headingId;
  section.setAttribute('aria-labelledby', headingId);
  disposers.push(headingComp.destroy);

  // Create description
  let descComp:
    | { el: HTMLElement | DocumentFragment; destroy: () => void }
    | undefined;
  if (description) {
    descComp = Text({
      color: 'text-muted',
      align: variant === 'centered' ? 'center' : undefined,
      text: description,
    });
    disposers.push(descComp.destroy);
  }

  // Text block groups eyebrow + heading + description (Close Friends spacing via SCSS)
  const textBlock = document.createElement('div');
  textBlock.classList.add('ui-cta-text-block');

  // Eyebrow label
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
  if (descComp) textBlock.appendChild(descComp.el);

  // Actions area
  const actionsArea = document.createElement('div');
  actionsArea.classList.add('ui-cta-actions');
  captureSlot(actionsArea, 'actions');
  actionsArea.appendChild(unwrapSlot(childFragment, 'actions'));

  if (variant === 'inline') {
    // Inline: text left, buttons right
    container.classList.add('ui-cta-content');
    container.setAttribute('data-variant', 'inline');
    container.appendChild(textBlock);
    container.appendChild(actionsArea);
  } else {
    // Centered (default)
    container.classList.add('ui-cta-content');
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
