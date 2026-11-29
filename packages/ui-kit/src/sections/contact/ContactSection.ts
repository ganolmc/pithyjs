/** @codex
{
  "id": "pithy.ui-kit.contact-section",
  "title": "<ContactSection> Section Template",
  "category": "feature"
}
*/

import { captureChildren } from '@pithyjs/core';
import type { SpacingSize } from '@pithyjs/design-system';
import { Heading } from '../../atoms/content/heading/Heading';
import { Text } from '../../atoms/content/text/Text';
import { PY_CLASS } from '../../shared/common';
import { captureSlot, unwrapSlot } from '../../shared/slots';
import { isSafeHref } from '@pithyjs/shared';
import {
  clampHeadingLevel,
  validateSpacing,
  applyContainment,
  generateSectionHeadingId,
} from '../../shared/section';
import type { Reactive, ReactiveText } from '../../shared/clickable';
import { reconcileList } from '../../shared/reconcile-list';
import { createIconSlot } from '../../shared/icon-slot';
import { observeEntrance } from '../entrance';

/** @codexApi {"parent":"pithy.ui-kit.contact-section","name":"ContactInfo","stability":"stable","signature":"interface ContactInfo"} */
export interface ContactInfo {
  /** Contact method label (e.g., "Email", "Phone", "Address") */
  label: string;
  /** Contact value (e.g., "hello@example.com", "+1 555-0100") */
  value: string;
  /** Optional icon name */
  icon?: string;
  /** Optional link href (e.g., "mailto:", "tel:") */
  href?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.contact-section","name":"ContactSectionProps","stability":"stable","signature":"interface ContactSectionProps"} */
export interface ContactSectionProps {
  /** Section heading (default: "Contact Us") */
  heading?: ReactiveText;
  /** Heading level (default: 2) */
  headingLevel?: number;
  /** Section description */
  description?: ReactiveText;
  /** Contact information items */
  contacts?: Reactive<ContactInfo[]>;
  /** Vertical padding (default: "xl") */
  spacing?: SpacingSize;
  /** Optional anchor id */
  id?: string;
}

/**
 * Contact information section with details and form placeholder.
 *
 * Displays contact info (email, phone, address) in a semantic
 * `<address>` element. Children projected into the form area
 * (for V0.2 forms or external form embed).
 *
 * @example
 * ```html
 * <ContactSection heading="'Get in Touch'" contacts="contactItems">
 *   <p>Form coming soon</p>
 * </ContactSection>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.contact-section","name":"ContactSection","stability":"stable","signature":"(props?: ContactSectionProps) => { el: HTMLElement; destroy: () => void }"} */
export function ContactSection({
  heading = 'Contact Us',
  headingLevel: rawLevel = 2,
  description,
  contacts,
  spacing: rawSpacing = 'xl',
  id,
}: ContactSectionProps = {}): { el: HTMLElement; destroy: () => void } {
  const spacing = validateSpacing('ContactSection', rawSpacing, 'xl');
  const level = clampHeadingLevel(rawLevel);
  const disposers: Array<() => void> = [];

  // Capture projected children FIRST and clear context.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  // Root section
  const section = document.createElement('section');
  section.classList.add('ui-section', 'ui-contact', PY_CLASS[spacing]);
  if (id) section.id = id;

  // Contained wrapper — stack-to-row layout
  const container = document.createElement('div');
  applyContainment(container);
  container.classList.add('ui-contact-layout');
  section.appendChild(container);

  // Contact info side
  const infoSide = document.createElement('div');
  infoSide.classList.add('ui-contact-info');

  // Heading — link to section via aria-labelledby
  const headingId = generateSectionHeadingId('contact', id);
  const headingComp = Heading({ level, text: heading });
  const headingEl = headingComp.el as HTMLElement;
  headingEl.id = headingId;
  section.setAttribute('aria-labelledby', headingId);
  disposers.push(headingComp.destroy);
  infoSide.appendChild(headingEl);

  // Description
  if (description) {
    const descComp = Text({ color: 'text-muted', text: description });
    disposers.push(descComp.destroy);
    infoSide.appendChild(descComp.el);
  }

  const address = document.createElement('address');
  const list = document.createElement('ul');
  list.classList.add('u-list-reset', 'u-flex', 'u-vstack', 'u-gap-sm');
  // `u-list-reset` sets `list-style: none`, which strips list semantics in
  // Safari/VoiceOver. Restore them explicitly so AT still announces the
  // contact methods as a list. Mirrors Navbar / FeaturesSection.
  list.setAttribute('role', 'list');
  address.appendChild(list);
  infoSide.appendChild(address);

  disposers.push(
    reconcileList<ContactInfo>({
      parent: list,
      list: contacts ?? [],
      renderRow: contact => {
        const li = document.createElement('li');
        li.classList.add('ui-contact-item');

        const iconSlot = createIconSlot(li, 'md', () => li.firstChild);
        let valueEl: HTMLElement | undefined;
        let currentIsLink: boolean | undefined;

        /**
         * Write the label and value onto the element, by whichever mechanism
         * that element can actually be named through.
         *
         * The two branches are NOT stylistic. `<a>` is a nameable role, so
         * `aria-label` is honoured and keeps the visible text to the value
         * alone. A bare `<span>` is `role=generic`, where ARIA-in-HTML
         * **prohibits** naming — browsers and screen readers ignore
         * `aria-label` there, exactly as `Prose.ts:73-78` already documents for
         * `<Prose as="div">`.
         *
         * Both branches carried `aria-label` until Copilot caught it on #317.
         * The span branch is every contact WITHOUT a usable href — an address,
         * an office, and the `isSafeHref()` rejection path — so each of those
         * was announced as a bare value with its label silently dropped, while
         * a test asserting `getAttribute('aria-label')` passed. axe does not
         * flag this: a prohibited name is not a violation, it is simply
         * discarded.
         *
         * The span therefore carries its label as visually hidden TEXT.
         *
         * Note the mechanism carefully, because the obvious phrasing is wrong
         * and contradicts the paragraph above (Copilot, #317). The hidden text
         * does NOT become the span's accessible name — a `role=generic` element
         * has no accessible name at all; that is the same prohibition that
         * makes `aria-label` inert here. It works because a screen reader
         * simply announces the element's text in reading order, and the hidden
         * label is text sitting immediately before the value. "Name" is the
         * wrong model; "content, read in order" is the right one.
         */
        function applyValue(el: HTMLElement, c: ContactInfo, link: boolean) {
          el.textContent = '';
          if (link) {
            el.textContent = c.value;
            if (c.label)
              el.setAttribute('aria-label', `${c.label}: ${c.value}`);
            else el.removeAttribute('aria-label');
            return;
          }
          // Never left on a span: it would be inert, and its presence reads as
          // though the element were named.
          el.removeAttribute('aria-label');
          if (c.label) {
            const srLabel = document.createElement('span');
            srLabel.className = 'u-sr-only';
            // Trailing space so the name reads "Email: hello@example.com"
            // rather than running the two together.
            srLabel.textContent = `${c.label}: `;
            el.appendChild(srLabel);
          }
          el.appendChild(document.createTextNode(c.value));
        }

        function renderValue(c: ContactInfo): void {
          const isLink = typeof c.href === 'string' && isSafeHref(c.href);
          if (valueEl && currentIsLink === isLink) {
            if (isLink) (valueEl as HTMLAnchorElement).href = c.href!;
            applyValue(valueEl, c, isLink);
            return;
          }
          const next = isLink
            ? document.createElement('a')
            : document.createElement('span');
          // A stable hook for the value element itself. The span branch now
          // contains a second, visually hidden span, so "the last span in the
          // item" — which is how tests used to find this — resolves to the
          // LABEL rather than the value.
          next.classList.add('ui-contact-value');
          if (isLink) {
            next.classList.add('ui-nav-link');
            (next as HTMLAnchorElement).href = c.href!;
          }
          applyValue(next, c, isLink);
          if (valueEl) li.replaceChild(next, valueEl);
          else li.appendChild(next);
          valueEl = next;
          currentIsLink = isLink;
        }

        iconSlot.set(contact.icon);
        renderValue(contact);

        return {
          el: li,
          update: next => {
            iconSlot.set(next.icon);
            renderValue(next);
          },
          destroy: () => {
            iconSlot.destroy();
          },
        };
      },
    })
  );

  container.appendChild(infoSide);

  // Form placeholder side — projected children
  const formSide = document.createElement('div');
  formSide.classList.add('ui-contact-form');
  captureSlot(formSide, 'form');
  formSide.appendChild(unwrapSlot(childFragment, 'form'));
  container.appendChild(formSide);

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
