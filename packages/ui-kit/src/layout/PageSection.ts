/** @codex
{
  "id": "pithy.ui-kit.page-section",
  "title": "<PageSection> Layout Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { PY_CLASS, SECTION_TAGS, type SectionTag } from '../shared/common';
import { captureSlot } from '../shared/slots';
import {
  CONTAINER_BREAKPOINTS,
  type SpacingSize,
} from '@pithyjs/design-system';

/** @codexApi {"parent":"pithy.ui-kit.page-section","name":"PageSectionProps","stability":"stable","signature":"interface PageSectionProps"} */
export interface PageSectionProps {
  /** Vertical padding — maps to u-py-* utilities (default: "lg") */
  spacing?: SpacingSize;
  /** Apply max-width + centered layout with gutters (default: false) */
  contained?: boolean;
  /** Edge-to-edge viewport width breakout (default: false) */
  fullBleed?: boolean;
  /** Semantic HTML tag (default: "section") */
  as?: SectionTag;
  /** Optional anchor id */
  id?: string;
}

/**
 * Semantic page section wrapper with consistent vertical spacing,
 * optional containment, and full-bleed support.
 *
 * Named `PageSection` (not `Section`) to avoid collision with the
 * native HTML `<section>` element — same pattern as `NavLink`.
 *
 * @example
 * ```html
 * <PageSection spacing="'lg'" contained="true">
 *   <h2>Features</h2>
 *   <p>Content here</p>
 * </PageSection>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.page-section","name":"PageSection","stability":"stable","signature":"(props?: PageSectionProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function PageSection({
  spacing: rawSpacing = 'lg',
  contained = false,
  fullBleed = false,
  as: rawAs = 'section',
  id = undefined,
}: PageSectionProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const hasOwn = Object.prototype.hasOwnProperty;
  const validSpacing = hasOwn.call(PY_CLASS, rawSpacing);
  const validAs = (SECTION_TAGS as readonly string[]).includes(rawAs);

  if (import.meta.env?.DEV) {
    if (!validSpacing) {
      const valid = Object.keys(PY_CLASS).join(', ');
      console.warn(
        `[<PageSection>] Invalid spacing value: "${rawSpacing}". Expected one of: ${valid}. Falling back to "lg".`
      );
    }
    if (!validAs) {
      const valid = SECTION_TAGS.join(', ');
      console.warn(
        `[<PageSection>] Invalid as value: "${rawAs}". Expected one of: ${valid}. Falling back to "section".`
      );
    }
    if (contained && fullBleed) {
      console.warn(
        `[<PageSection>] "contained" and "fullBleed" are mutually exclusive. "fullBleed" takes precedence.`
      );
    }
  }

  const spacing = validSpacing ? rawSpacing : 'lg';
  const as = validAs ? rawAs : 'section';

  // Create wrapper element
  const wrapper = document.createElement(as);
  wrapper.classList.add(PY_CLASS[spacing]);

  // Optional anchor id
  if (id) wrapper.id = id;

  // Full-bleed takes precedence over contained (mutually exclusive)
  if (fullBleed) {
    wrapper.style.width = '100vw';
    wrapper.style.marginInline = 'calc(50% - 50vw)';
  } else if (contained) {
    wrapper.style.maxWidth = CONTAINER_BREAKPOINTS.xl;
    wrapper.style.marginInline = 'auto';
    wrapper.style.paddingInline = 'var(--space-md)';
  }

  captureSlot(wrapper, 'default');

  // Compile children through full pipeline
  const { el: childFragment, destroy } = renderChildren();
  wrapper.appendChild(childFragment);

  return {
    el: wrapper,
    destroy: () => {
      destroy();
      wrapper.replaceChildren();
    },
  };
}
