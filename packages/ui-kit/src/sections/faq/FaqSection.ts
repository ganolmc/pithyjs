/** @codex
{
  "id": "pithy.ui-kit.faq-section",
  "title": "<FaqSection> Section Template",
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
import type { Reactive, ReactiveText } from '../../shared/clickable';
import { observeEntrance } from '../entrance';
import {
  Accordion,
  type AccordionItem,
  type AccordionMode,
} from '../../organisms/content/Accordion';

/** @codexApi {"parent":"pithy.ui-kit.faq-section","name":"FaqItem","stability":"stable","signature":"interface FaqItem"} */
export interface FaqItem {
  /** The question, rendered as the disclosure trigger. String or reactive accessor. */
  question: ReactiveText;
  /** The answer, revealed when the item is open. String or reactive accessor. */
  answer: ReactiveText;
  /** Force this item open on first render. */
  open?: boolean;
}

/** @codexApi {"parent":"pithy.ui-kit.faq-section","name":"FaqSectionProps","stability":"stable","signature":"interface FaqSectionProps"} */
export interface FaqSectionProps {
  /** Section heading (default: "Frequently asked questions") */
  heading?: ReactiveText;
  /** Heading level (default: 2) */
  headingLevel?: number;
  /** Section description below the heading */
  subheading?: ReactiveText;
  /** Short uppercase kicker above the heading */
  eyebrow?: string;
  /** Question / answer pairs to display */
  items: Reactive<FaqItem[]>;
  /**
   * Disclosure behavior (default: "multi"). "single" closes sibling answers
   * when one opens; "multi" lets answers stay open independently.
   */
  mode?: AccordionMode;
  /** Which item index(es) start open (index or array of indices) */
  defaultOpen?: number | number[];
  /** Vertical padding (default: "xl") */
  spacing?: SpacingSize;
  /** Optional anchor id */
  id?: string;
}

function faqToAccordionItem(faq: FaqItem): AccordionItem {
  return { title: faq.question, content: faq.answer, open: faq.open };
}

/**
 * FAQ section composed from the {@link Accordion} organism. Renders a heading,
 * optional eyebrow/subheading, and a stack of native `<details>` disclosures —
 * one per question. Question/answer pairs are passed as a typed array prop.
 *
 * @example
 * ```html
 * <FaqSection heading="'FAQ'" mode="'single'" items="faqs" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.faq-section","name":"FaqSection","stability":"stable","signature":"(props: FaqSectionProps) => { el: HTMLElement; destroy: () => void }"} */
export function FaqSection({
  heading = 'Frequently asked questions',
  headingLevel: rawLevel = 2,
  subheading,
  eyebrow,
  items,
  mode = 'multi',
  defaultOpen,
  spacing: rawSpacing = 'xl',
  id,
}: FaqSectionProps): { el: HTMLElement; destroy: () => void } {
  const spacing = validateSpacing('FaqSection', rawSpacing, 'xl');
  const level = clampHeadingLevel(rawLevel);
  const disposers: Array<() => void> = [];

  // Capture projected children FIRST and clear context.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  // Root section
  const section = document.createElement('section');
  section.classList.add('ui-section', 'ui-faq', PY_CLASS[spacing]);
  if (id) section.id = id;

  // Contained wrapper
  const container = document.createElement('div');
  applyContainment(container);
  container.classList.add('ui-faq-layout');
  section.appendChild(container);

  // Section header (eyebrow + heading + subheading)
  const header = document.createElement('div');
  header.classList.add('ui-faq-header');

  if (typeof eyebrow === 'string' && eyebrow.trim().length > 0) {
    const eyebrowEl = document.createElement('span');
    eyebrowEl.classList.add('ui-section-eyebrow');
    eyebrowEl.textContent = eyebrow.trim();
    header.appendChild(eyebrowEl);
  }

  const headingId = generateSectionHeadingId('faq', id);
  const headingComp = Heading({ level, align: 'center', text: heading });
  const headingEl = headingComp.el as HTMLElement;
  headingEl.id = headingId;
  section.setAttribute('aria-labelledby', headingId);
  disposers.push(headingComp.destroy);
  header.appendChild(headingEl);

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

  // Disclosure list — compose the Accordion organism. Map FAQ shape → item
  // shape, preserving reactivity when `items` is an accessor.
  const accordionItems: Reactive<AccordionItem[]> =
    typeof items === 'function'
      ? () => (items as () => FaqItem[])().map(faqToAccordionItem)
      : ((items ?? []) as FaqItem[]).map(faqToAccordionItem);

  const accordion = Accordion({
    items: accordionItems,
    mode,
    defaultOpen,
  });
  disposers.push(accordion.destroy);
  container.appendChild(accordion.el);

  // Projected children (below the accordion, e.g. a "still have questions?"
  // contact link). Always create the slot so the site builder can project.
  const slotArea = document.createElement('div');
  captureSlot(slotArea, 'extras');
  if (childFragment.childNodes.length > 0) {
    slotArea.appendChild(unwrapSlot(childFragment, 'extras'));
  }
  container.appendChild(slotArea);

  // Entrance animation
  disposers.push(observeEntrance(section));

  return {
    el: section,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<FaqSection>] disposer threw:', err);
          }
        }
      }
      disposers.length = 0;
      section.replaceChildren();
    },
  };
}
