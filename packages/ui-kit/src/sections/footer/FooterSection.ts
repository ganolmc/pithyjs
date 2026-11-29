/** @codex
{
  "id": "pithy.ui-kit.footer-section",
  "title": "<FooterSection> Section Template",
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
} from '../../shared/section';
import {
  bindReactive,
  readReactive,
  hasReactive,
  type Reactive,
  type ReactiveText,
} from '../../shared/clickable';
import { reconcileList } from '../../shared/reconcile-list';
import { observeEntrance } from '../entrance';

/** @codexApi {"parent":"pithy.ui-kit.footer-section","name":"FooterLinkGroup","stability":"stable","signature":"interface FooterLinkGroup"} */
export interface FooterLinkGroup {
  /** Group heading */
  title: string;
  /** Links in this group */
  links: Array<{ label: string; href: string }>;
}

/** @codexApi {"parent":"pithy.ui-kit.footer-section","name":"FooterSectionProps","stability":"stable","signature":"interface FooterSectionProps"} */
export interface FooterSectionProps {
  /** Navigation link groups */
  groups?: Reactive<FooterLinkGroup[]>;
  /** Brand name for copyright line */
  brandName?: ReactiveText;
  /** Copyright year — defaults to current year */
  copyrightYear?: number;
  /** Heading level for group titles (default: 3) */
  headingLevel?: number;
  /** Vertical padding (default: "lg") */
  spacing?: SpacingSize;
  /** Optional anchor id */
  id?: string;
}

/**
 * Page footer with navigation link groups, optional branding,
 * and copyright. Uses semantic `<footer>` element.
 *
 * Children projected between navigation and copyright for
 * custom content (social icons, newsletter signup, etc.).
 *
 * @example
 * ```html
 * <FooterSection brandName="'PithyJS'" groups="footerGroups">
 * </FooterSection>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.footer-section","name":"FooterSection","stability":"stable","signature":"(props?: FooterSectionProps) => { el: HTMLElement; destroy: () => void }"} */
export function FooterSection({
  groups,
  brandName,
  copyrightYear,
  headingLevel: rawLevel = 3,
  spacing: rawSpacing = 'lg',
  id,
}: FooterSectionProps = {}): { el: HTMLElement; destroy: () => void } {
  const spacing = validateSpacing('FooterSection', rawSpacing);
  const level = clampHeadingLevel(rawLevel);
  const disposers: Array<() => void> = [];

  // Capture projected children FIRST and clear context.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  // Root footer element
  const footer = document.createElement('footer');
  footer.classList.add('ui-section', 'ui-footer', PY_CLASS[spacing]);
  if (id) footer.id = id;

  // Contained wrapper
  const container = document.createElement('div');
  applyContainment(container);
  container.classList.add('ui-footer-layout');
  footer.appendChild(container);

  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Footer');
  const grid = document.createElement('div');
  grid.classList.add('ui-footer-nav-grid');
  nav.appendChild(grid);
  container.appendChild(nav);
  // No groups, no empty "Footer" landmark.
  disposers.push(
    bindReactive(hasReactive(groups), () => {
      const list = readReactive(groups ?? []);
      nav.hidden = !Array.isArray(list) || list.length === 0;
    })
  );

  function linksEqual(
    a: FooterLinkGroup['links'],
    b: FooterLinkGroup['links']
  ): boolean {
    const aa = Array.isArray(a) ? a : [];
    const bb = Array.isArray(b) ? b : [];
    if (aa.length !== bb.length) return false;
    return aa.every(
      (link, i) => link.label === bb[i].label && link.href === bb[i].href
    );
  }

  function renderLinks(list: HTMLElement, group: FooterLinkGroup): void {
    list.replaceChildren();
    const safeLinks = Array.isArray(group.links) ? group.links : [];
    for (const link of safeLinks) {
      const li = document.createElement('li');
      if (typeof link.href === 'string' && isSafeHref(link.href)) {
        const a = document.createElement('a');
        a.classList.add('ui-nav-link');
        a.href = link.href;
        a.textContent = link.label;
        li.appendChild(a);
      } else {
        li.textContent = link.label;
      }
      list.appendChild(li);
    }
  }

  disposers.push(
    reconcileList<FooterLinkGroup>({
      parent: grid,
      list: groups ?? [],
      renderRow: group => {
        const col = document.createElement('div');
        col.classList.add('ui-footer-group');

        const titleComp = Heading({ level, size: 'xs', weight: 'semibold' });
        (titleComp.el as HTMLElement).textContent = group.title;
        col.appendChild(titleComp.el);

        const list = document.createElement('ul');
        list.classList.add('u-list-reset', 'ui-footer-link-list');
        // `u-list-reset` sets `list-style: none`, which strips list semantics
        // in Safari/VoiceOver. Restore them explicitly so AT still announces
        // the link group as a list. Mirrors Navbar / FeaturesSection.
        list.setAttribute('role', 'list');
        renderLinks(list, group);
        col.appendChild(list);
        let currentLinks = group.links;

        return {
          el: col,
          update: next => {
            (titleComp.el as HTMLElement).textContent = next.title;
            if (!linksEqual(currentLinks, next.links)) {
              renderLinks(list, next);
              currentLinks = next.links;
            }
          },
          destroy: () => {
            titleComp.destroy();
          },
        };
      },
    })
  );

  // Projected children (social icons, newsletter, etc.)
  // Always create the slot so the site builder renderer can project into it.
  const slotArea = document.createElement('div');
  captureSlot(slotArea, 'extras');
  if (childFragment.childNodes.length > 0) {
    slotArea.appendChild(unwrapSlot(childFragment, 'extras'));
  }
  container.appendChild(slotArea);

  // Divider + copyright
  const hr = document.createElement('hr');
  hr.classList.add('ui-footer-divider');
  container.appendChild(hr);

  const year = copyrightYear ?? new Date().getFullYear();
  const copyrightComp = Text({ size: 'sm', color: 'text-muted', as: 'p' });
  const copyrightEl = copyrightComp.el as HTMLElement;
  copyrightEl.classList.add('ui-footer-copyright');

  const small = document.createElement('small');
  const copyrightText = small.appendChild(document.createTextNode(''));
  disposers.push(
    bindReactive(hasReactive(brandName), () => {
      const name = readReactive(brandName);
      // "Rye & Co." already ends the sentence.
      const end = /[.!?]$/.test(name ?? '') ? '' : '.';
      copyrightText.nodeValue = name
        ? `\u00A9 ${year} ${name}${end} All rights reserved.`
        : `\u00A9 ${year}. All rights reserved.`;
    })
  );
  copyrightEl.appendChild(small);
  disposers.push(copyrightComp.destroy);
  container.appendChild(copyrightEl);

  // Entrance animation
  disposers.push(observeEntrance(footer));

  return {
    el: footer,
    destroy: () => {
      for (const dispose of disposers) dispose();
      footer.replaceChildren();
    },
  };
}
