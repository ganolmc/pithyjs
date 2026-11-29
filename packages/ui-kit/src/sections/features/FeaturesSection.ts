/** @codex
{
  "id": "pithy.ui-kit.features-section",
  "title": "<FeaturesSection> Section Template",
  "category": "feature"
}
*/

import { captureChildren } from '@pithyjs/core';
import type { SpacingSize } from '@pithyjs/design-system';
import { Heading } from '../../atoms/content/heading/Heading';
import { Text } from '../../atoms/content/text/Text';
import { PY_CLASS } from '../../shared/common';
import { captureSlot, unwrapSlot } from '../../shared/slots';
import {
  clampHeadingLevel,
  validateSpacing,
  applyContainment,
  generateSectionHeadingId,
} from '../../shared/section';
import {
  readReactive,
  type Reactive,
  type ReactiveText,
} from '../../shared/clickable';
import { reconcileList } from '../../shared/reconcile-list';
import { createIconSlot } from '../../shared/icon-slot';
import { observeEntrance } from '../entrance';

/** @codexApi {"parent":"pithy.ui-kit.features-section","name":"FeatureItem","stability":"stable","signature":"interface FeatureItem"} */
export interface FeatureItem {
  /** Icon name (rendered as decorative icon) */
  icon?: string;
  /** Feature title */
  title: string;
  /** Feature description */
  description: string;
}

/** @codexApi {"parent":"pithy.ui-kit.features-section","name":"FeaturesVariant","stability":"stable","signature":"type FeaturesVariant = \"icon\" | \"numbered\""} */
export type FeaturesVariant = 'icon' | 'numbered';

/** @codexApi {"parent":"pithy.ui-kit.features-section","name":"FeaturesSectionProps","stability":"stable","signature":"interface FeaturesSectionProps"} */
export interface FeaturesSectionProps {
  /** Section heading */
  heading?: ReactiveText;
  /** Heading level (default: 2) */
  headingLevel?: number;
  /** Section description below heading */
  subheading?: ReactiveText;
  /** Feature items to display */
  items: Reactive<FeatureItem[]>;
  /** Number of columns (2-4, default: 3) */
  columns?: number;
  /** Vertical padding (default: "xl") */
  spacing?: SpacingSize;
  /**
   * Display mode (default: "icon").
   * - `"icon"` — each item shows its decorative icon (the classic feature grid).
   * - `"numbered"` — a "steps" / "how it works" mode: each item shows its
   *   1-based ordinal as a prominent step number instead of an icon. The grid
   *   renders as an ordered `<ol>` so assistive tech announces the sequence;
   *   an item's `icon` is ignored (steps are numbered, not icon'd).
   */
  variant?: FeaturesVariant;
  /** Optional anchor id */
  id?: string;
}

/**
 * Feature grid section with icon, heading, and description per item.
 *
 * Renders a responsive grid of feature cards. Items are passed as a
 * typed array prop. Optional section heading and subheading above the grid.
 * Children projected below the grid for additional content.
 *
 * @example
 * ```html
 * <FeaturesSection heading="'Features'" items="features">
 * </FeaturesSection>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.features-section","name":"FeaturesSection","stability":"stable","signature":"(props: FeaturesSectionProps) => { el: HTMLElement; destroy: () => void }"} */
export function FeaturesSection({
  heading,
  headingLevel: rawLevel = 2,
  subheading,
  items,
  columns: rawColumns = 3,
  spacing: rawSpacing = 'xl',
  variant: rawVariant = 'icon',
  id,
}: FeaturesSectionProps): { el: HTMLElement; destroy: () => void } {
  if (import.meta.env?.DEV) {
    const initial = readReactive(items);
    if (!Array.isArray(initial) || initial.length === 0) {
      console.warn(`[<FeaturesSection>] items must be a non-empty array.`);
    }
    if (rawVariant !== 'icon' && rawVariant !== 'numbered') {
      console.warn(
        `[<FeaturesSection>] Invalid variant: "${rawVariant}". Expected "icon" or "numbered". Falling back to "icon".`
      );
    }
  }

  const spacing = validateSpacing('FeaturesSection', rawSpacing, 'xl');
  const level = clampHeadingLevel(rawLevel);
  const columns = Math.max(2, Math.min(4, Math.round(rawColumns || 3)));
  const variant: FeaturesVariant =
    rawVariant === 'numbered' ? 'numbered' : 'icon';
  const disposers: Array<() => void> = [];

  // Capture projected children FIRST and clear context.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  // Root section
  const section = document.createElement('section');
  section.classList.add('ui-section', 'ui-features', PY_CLASS[spacing]);
  if (id) section.id = id;

  // Contained wrapper
  const container = document.createElement('div');
  applyContainment(container);
  container.classList.add('ui-features-layout');
  section.appendChild(container);

  // Fallback accessible label when no heading is provided
  if (!heading) {
    section.setAttribute('aria-label', 'Features');
  }

  // Section header (heading + subheading)
  if (heading || subheading) {
    const header = document.createElement('div');
    header.classList.add('ui-features-header');

    if (heading) {
      const headingId = generateSectionHeadingId('features', id);
      const headingComp = Heading({ level, align: 'center', text: heading });
      const headingEl = headingComp.el as HTMLElement;
      headingEl.id = headingId;
      section.setAttribute('aria-labelledby', headingId);
      disposers.push(headingComp.destroy);
      header.appendChild(headingEl);
    }

    if (subheading) {
      const subComp = Text({
        color: 'text-muted',
        align: 'center',
        text: subheading,
      });
      disposers.push(subComp.destroy);
      header.appendChild(subComp.el);
    }

    container.appendChild(header);
  }

  // Feature grid — column count drives CSS layout via data-attribute.
  // Numbered ("steps") mode uses an ordered <ol> so assistive tech announces
  // the sequence; icon mode keeps its <div> markup unchanged.
  const grid = document.createElement(variant === 'numbered' ? 'ol' : 'div');
  grid.classList.add('ui-features-grid');
  grid.setAttribute('data-columns', String(columns));
  if (variant === 'numbered') {
    grid.setAttribute('data-variant', 'numbered');
    // The grid is styled `list-style: none`, which strips list semantics in
    // Safari/VoiceOver. Restore them explicitly so AT still announces the
    // sequence (the visible step number is aria-hidden). Mirrors Navbar.
    grid.setAttribute('role', 'list');
  }
  container.appendChild(grid);

  const itemLevel = Math.min(level + 1, 6);

  disposers.push(
    reconcileList<FeatureItem>({
      parent: grid,
      list: items,
      renderRow: (item, index) => {
        // Numbered ("steps") mode — each card is an <li> with a step number in
        // place of the icon. Even when an item defines `icon`, the number takes
        // the slot (steps are numbered, not icon'd).
        if (variant === 'numbered') {
          const card = document.createElement('li');
          card.classList.add('ui-features-card');

          // Decorative step number — the <ol> already conveys ordering to AT,
          // so hide the visible ordinal to avoid double-announcing.
          const step = document.createElement('span');
          step.classList.add('ui-features-step');
          step.setAttribute('aria-hidden', 'true');
          step.textContent = String(index + 1);

          const titleComp = Heading({ level: itemLevel, size: 'lg' });
          (titleComp.el as HTMLElement).textContent = item.title;

          const descComp = Text({ size: 'base', color: 'text-muted' });
          (descComp.el as HTMLElement).textContent = item.description;

          card.appendChild(step);
          card.appendChild(titleComp.el);
          card.appendChild(descComp.el);

          return {
            el: card,
            update: (next, nextIndex) => {
              step.textContent = String(nextIndex + 1);
              (titleComp.el as HTMLElement).textContent = next.title;
              (descComp.el as HTMLElement).textContent = next.description;
            },
            destroy: () => {
              titleComp.destroy();
              descComp.destroy();
            },
          };
        }

        // Icon mode (default) — unchanged.
        const card = document.createElement('div');
        card.classList.add('ui-features-card');

        const titleComp = Heading({ level: itemLevel, size: 'lg' });
        (titleComp.el as HTMLElement).textContent = item.title;

        const descComp = Text({ size: 'base', color: 'text-muted' });
        (descComp.el as HTMLElement).textContent = item.description;

        card.appendChild(titleComp.el);
        card.appendChild(descComp.el);

        const iconSlot = createIconSlot(card, 'xl', () => titleComp.el);
        iconSlot.set(item.icon);

        return {
          el: card,
          update: next => {
            iconSlot.set(next.icon);
            (titleComp.el as HTMLElement).textContent = next.title;
            (descComp.el as HTMLElement).textContent = next.description;
          },
          destroy: () => {
            iconSlot.destroy();
            titleComp.destroy();
            descComp.destroy();
          },
        };
      },
    })
  );

  // Projected children (below grid, e.g. "See all features" link)
  // Always create the slot so the site builder renderer can project into it.
  const slotArea = document.createElement('div');
  captureSlot(slotArea, 'extras');
  if (childFragment.childNodes.length > 0) {
    slotArea.appendChild(unwrapSlot(childFragment, 'extras'));
  }
  container.appendChild(slotArea);

  // Entrance animation — observe section root, stagger grid cards
  disposers.push(observeEntrance(section));
  disposers.push(observeEntrance(grid, { stagger: true }));

  return {
    el: section,
    destroy: () => {
      for (const dispose of disposers) dispose();
      section.replaceChildren();
    },
  };
}
