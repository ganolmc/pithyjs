/** @codex
{
  "id": "pithy.ui-kit.side-nav",
  "title": "<SideNav> Organism",
  "category": "feature",
  "risk": "medium"
}
*/

import { captureChildren } from '@pithyjs/core';
import { CONTAINER_BREAKPOINTS } from '@pithyjs/design-system';
import {
  getGlobalRouter,
  onGlobalRouter,
  routerLink,
  cleanupRouterDirectives,
  PREFETCH_STRATEGIES,
  type PrefetchStrategy,
} from '@pithyjs/router';
import { isSafeHref } from '@pithyjs/shared';
import { computed, createRoot } from '@pithyjs/signals';

import { Badge } from '../../atoms/content/badge/Badge';
import { Icon } from '../../atoms/content/icon/Icon';
import {
  bindReactive,
  hasReactive,
  readReactive,
  type ReactiveText,
} from '../../shared/clickable';
import { nextUid } from '../../shared/common';
import {
  acquireScrollLock,
  inertOutside,
  releaseScrollLock,
} from '../../shared/drawerLocks';
import { publishHeaderOffset } from '../../shared/headerOffset';
import { CLOSE_ICON, MENU_ICON, PANEL_ICON } from '../../shared/icons';
import {
  readPersistedFlags,
  writePersistedFlags,
} from '../../shared/persistedFlags';
import { validateEnum } from '../../shared/section';
import { captureSlot, extractSlot } from '../../shared/slots';

/**
 * One entry in the menu: a link (`href`), a group (`items`), or both at once,
 * a page that also has pages under it.
 */
/** @codexApi {"parent":"pithy.ui-kit.side-nav","name":"SideNavItem","stability":"experimental","signature":"interface SideNavItem"} */
export interface SideNavItem {
  /** Visible label. An entry without one is dropped. */
  label: string;
  /**
   * Destination path. Omit for a group that is not a page itself. Entries are
   * told apart by path alone: of two that differ only in their query, the
   * first is the one marked current.
   */
  href?: string;
  /**
   * Icon name, from the app's sprite or the built-in catalog. Shown on
   * top-level entries only; the collapsed menu shows a top-level entry without
   * one as its first letter.
   */
  icon?: string;
  /** Pages under this one. Up to three levels are meant to be read in a menu. */
  items?: SideNavItem[];
  /**
   * Heading that starts a new section at this entry. The entries after it
   * belong to the section until another `section` begins. Top level only.
   */
  section?: string;
  /**
   * Short text at the end of the row, usually a count. Pass an accessor for a
   * live value. Empty text or `"0"` shows nothing.
   */
  badge?: ReactiveText;
  /** What the badge means, for screen readers: "2 waiting for approval". */
  badgeLabel?: ReactiveText;
  /**
   * Show the entry as a placeholder that leads nowhere yet: never active and
   * out of the tab order. Its `items` are not shown; its `badge` reads as
   * plain text, for a note such as "Soon".
   */
  disabled?: boolean;
  /** Current only on exactly this path, not on the paths under it. */
  exactActive?: boolean;
  /** Prefetch strategy. Requires a mounted router; default `"none"`. */
  prefetch?: PrefetchStrategy;
  /** `"_blank"` opens in a new tab (with `rel="noopener noreferrer"`). */
  target?: '_blank' | '_self';
  /** Whether a group starts open when the user has no saved choice. Default `false`. */
  defaultOpen?: boolean;
  /**
   * Stable key for this group's saved open state. Defaults to the `/`-joined
   * labels leading to it, so set it if labels may change.
   */
  id?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.side-nav","name":"SideNavProps","stability":"experimental","signature":"interface SideNavProps"} */
export interface SideNavProps {
  /** REQUIRED: accessible name for the `<nav>`. A page may have several. */
  label: string;
  /** The menu's entries. */
  items?: SideNavItem[];
  /** App name shown at the top, beside its mark. */
  brand?: string;
  /**
   * Square logo for the mark. Without it the mark is the brand's first letter.
   * Shown only with `brand`, which names the link.
   */
  brandImageSrc?: string;
  /** Where the brand links to. Default `"/"`. */
  brandHref?: string;
  /** Whether the menu can be collapsed to icons. Default `true`. */
  collapsible?: boolean;
  /** Start collapsed when the user has no saved choice. Default `false`. */
  defaultCollapsed?: boolean;
  /**
   * `localStorage` key for what the user collapsed and opened. Default
   * `"pithy:side-nav"`; `null` saves nothing. Two menus on one origin need
   * two keys.
   */
  storageKey?: string | null;
  /** Id of the element the skip link jumps to. Default `"main-content"`. */
  skipToContentTarget?: string;
  /** Extra class names appended after `ui-side-nav`. */
  class?: string;
  /** `id` for the `<nav>`. */
  id?: string;
}

/** Default `localStorage` key for the menu's saved state. */
/** @codexApi {"parent":"pithy.ui-kit.side-nav","name":"DEFAULT_SIDE_NAV_STORAGE_KEY","stability":"experimental","signature":"'pithy:side-nav'"} */
export const DEFAULT_SIDE_NAV_STORAGE_KEY = 'pithy:side-nav';

/**
 * From this viewport width up the menu is a side column; below it, a top bar
 * and a drawer. `side-nav.scss` derives the same width from the same tokens.
 *
 * A media query, not a container query: whether there is room for a column
 * beside the page is a question about the viewport, and the menu's own box is
 * only as wide as the menu.
 */
const WIDE = `(min-width: ${CONTAINER_BREAKPOINTS.md})`;

/** The deepest level (0 = top) a menu this narrow can show legibly. */
const MAX_DEPTH = 2;

interface Group {
  key: string;
  parent: Group | null;
  li: HTMLLIElement;
  toggle: HTMLButtonElement;
  /** Wraps the sublist. In the collapsed menu, a top-level one is the popover. */
  panel: HTMLDivElement;
  /** The icon button that opens `panel` in the collapsed menu. Top level only. */
  trigger: HTMLButtonElement | null;
  /** Says "Contains current page" on `trigger` while that is true. */
  here: HTMLElement | null;
  defaultOpen: boolean;
  open: boolean;
}

interface Link {
  path: string;
  exact: boolean;
  /** The row's link and, for a top-level group, its twin inside the popover. */
  anchors: HTMLAnchorElement[];
  li: HTMLLIElement;
  /** The groups to open when this link is current, its own group included. */
  group: Group | null;
}

/** The path an href is matched on, or `null` when it names no page here. */
function pagePath(href: string): string | null {
  if (!href.startsWith('/') || href.startsWith('//') || href.includes('#')) {
    return null;
  }
  return normalizePath(href);
}

/**
 * A path as the browser writes it, so `/café` and `/caf%C3%A9` are one page.
 * The browser keeps the case of an escape it is given, so `%c3` becomes `%C3`
 * here. Encoded separators such as `%2F` stay encoded.
 */
function normalizePath(path: string): string {
  try {
    // Only the path is read; the host is a placeholder.
    const { pathname } = new URL(path, 'http://localhost');
    return trimSlash(
      pathname.replace(/%[\da-f]{2}/gi, escape => escape.toUpperCase())
    );
  } catch {
    return trimSlash(path.split('?')[0]);
  }
}

function trimSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

function setAttr(el: Element, name: string, value: string | null): void {
  if (el.getAttribute(name) === value) return;
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}

/**
 * An app's main menu, down the side of the page.
 *
 * Wide viewports show a column that can collapse to icons; narrow ones show a
 * top bar whose button opens the same menu as a drawer. The component renders
 * only the menu. `ui-side-nav-layout`, a class in the same stylesheet, puts the
 * page beside the column or under the bar:
 *
 * ```html
 * <div class="ui-side-nav-layout">
 *   <SideNav label="'Main'" brand="'Acme'" items="items" />
 *   <main id="main-content">…</main>
 * </div>
 * ```
 *
 * For a documentation tree use `<DocsSidebar>`; for a horizontal bar, `<Navbar>`.
 *
 * ### Keyboard
 * WAI-ARIA APG *Disclosure Navigation*, like `<DocsSidebar>`: links are links,
 * and every arrow is a `<button aria-expanded>`. Tab, Enter and Space come from
 * the browser, and so does Escape, which closes the drawer and the collapsed
 * menu's popovers. It does not close a group that is open in the column.
 *
 * ### Current page
 * Exactly one entry is current: the one whose `href` is the longest match for
 * the path. On its own page it has `aria-current="page"`; on a page under it
 * that has no entry, `aria-current="true"`. The groups around it open when it
 * becomes current, and go back to the user's choice when it no longer is. So a
 * group closed by hand opens again on moving to another of its pages.
 *
 * On first startup the menu may render before the router mounts. It then stays
 * with that router, as its links do. An app that replaces its router mounts the
 * new one first, as the global router, and then renders the menu again: a menu
 * rendered in between follows the old one.
 *
 * ### Slots
 * `footer` sits at the bottom and hides in the collapsed menu; `actions` sits
 * beside it and stays, so it should hold icon-sized controls. Children with no
 * slot go to `footer`.
 *
 * @param props - {@link SideNavProps}
 * @returns The `<nav>` element and its `destroy` teardown.
 */
/** @codexApi {"parent":"pithy.ui-kit.side-nav","name":"SideNav","stability":"experimental","signature":"(props: SideNavProps) => { el: HTMLElement; destroy: () => void }"} */
export function SideNav({
  label,
  items,
  brand,
  brandImageSrc,
  brandHref = '/',
  collapsible = true,
  defaultCollapsed = false,
  storageKey = DEFAULT_SIDE_NAV_STORAGE_KEY,
  skipToContentTarget = 'main-content',
  class: className,
  id,
}: SideNavProps): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];
  // First, before any inner component can claim the projected children.
  const children = captureChildren();
  disposers.push(children.destroy);

  const brandText = typeof brand === 'string' ? brand.trim() : '';
  if (import.meta.env?.DEV) {
    if (typeof label !== 'string' || !label.trim()) {
      console.warn(
        '[<SideNav>] `label` is required: a page may have several <nav> elements, and each needs its own accessible name.'
      );
    }
    if (brandImageSrc && !brandText) {
      console.warn(
        '[<SideNav>] `brand` is required with `brandImageSrc`: it names the brand link, which is not shown without it.'
      );
    }
  }

  const key =
    typeof storageKey === 'string' && storageKey.trim()
      ? storageKey.trim()
      : null;
  const collapsedKey = key && `${key}:collapsed`;
  const savedOpen = readPersistedFlags(key);
  let collapsed =
    collapsible &&
    (readPersistedFlags(collapsedKey).collapsed ?? defaultCollapsed);

  const groups: Group[] = [];
  const links: Link[] = [];
  const brandLinks: HTMLAnchorElement[] = [];
  /** The group whose popover is open in the collapsed menu. */
  let floating: Group | null = null;
  const seenKeys = new Set<string>();

  const findRouter = () => {
    try {
      return getGlobalRouter();
    } catch {
      return null;
    }
  };
  const router = findRouter();

  const listen = (
    target: EventTarget,
    type: string,
    handler: (event: Event) => void,
    capture = false
  ): void => {
    target.addEventListener(type, handler, capture);
    disposers.push(() => target.removeEventListener(type, handler, capture));
  };

  /* ---------------------------------------------------------------- */
  /*  Building blocks                                                  */
  /* ---------------------------------------------------------------- */

  function create<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    name: string
  ): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    el.classList.add(`ui-side-nav-${name}`);
    return el;
  }

  function createButton(name: string, svg?: string): HTMLButtonElement {
    const button = create('button', name);
    button.type = 'button';
    if (svg) {
      button.classList.add('ui-side-nav-control');
      button.innerHTML = svg;
    }
    return button;
  }

  /** The mark and the name. The menu shows one, and the narrow bar another. */
  function createBrand(): HTMLAnchorElement | null {
    // An image alone would be a link without a name.
    if (!brandText) return null;
    const link = create('a', 'brand');
    link.href = isSafeHref(brandHref) ? brandHref : '/';
    let mark: HTMLElement;
    if (brandImageSrc) {
      const img = create('img', 'mark');
      img.src = brandImageSrc;
      img.alt = '';
      mark = img;
    } else {
      mark = create('span', 'mark');
      mark.textContent = firstLetter(brandText);
      mark.setAttribute('aria-hidden', 'true');
    }
    const text = create('span', 'brand-text');
    text.textContent = brandText;
    link.append(mark, text);
    bindLink(link, 'none', true);
    brandLinks.push(link);
    return link;
  }

  function firstLetter(text: string): string {
    return (Array.from(text)[0] ?? '').toUpperCase();
  }

  function bindLink(
    anchor: HTMLAnchorElement,
    prefetch: PrefetchStrategy,
    exact: boolean
  ): void {
    // Tagged even without a router, so one that mounts later still binds it.
    anchor.setAttribute('data-router-link', '');
    anchor.setAttribute('data-prefetch', prefetch);
    if (exact) anchor.setAttribute('exact-match', '');
    disposers.push(() => cleanupRouterDirectives(anchor));
    if (router) {
      anchor.setAttribute('data-router-bound', 'true');
      routerLink(anchor, router, { exactMatch: exact, prefetch });
    }
  }

  /** An entry's badge, `''` when there is nothing to show. */
  function badgeOf(item: SideNavItem): () => string {
    const read = (): string => {
      const text = String(readReactive(item.badge ?? '') ?? '').trim();
      return text === '0' ? '' : text;
    };
    // Shared by everything that shows it, so one change is one read.
    if (hasReactive(item.badge)) {
      // A computed holds on to its sources until its owner goes, and a menu
      // created outside any owner has none but this.
      return createRoot(dispose => {
        disposers.push(dispose);
        return computed(read);
      });
    }
    const text = read();
    return () => text;
  }

  /**
   * Fill a row, or the button that stands in for a group in the collapsed menu
   * (`compact`). That button has no room for a badge: it gets a dot, and says
   * in words what the badge shows.
   */
  function fillRow(
    row: HTMLElement,
    item: SideNavItem,
    depth: number,
    badge: () => string,
    isGroup: boolean,
    compact = false
  ): void {
    const text = item.label.trim();
    if (depth === 0) {
      if (item.icon) {
        const icon = Icon({ name: item.icon, decorative: true, size: 'md' });
        disposers.push(icon.destroy);
        const holder = create('span', 'icon');
        holder.appendChild(icon.el);
        row.appendChild(holder);
      } else {
        const letter = create('span', 'letter');
        letter.textContent = firstLetter(text);
        letter.setAttribute('aria-hidden', 'true');
        row.appendChild(letter);
      }
    }

    const name = create('span', 'label');
    name.textContent = text;
    row.appendChild(name);

    if (item.badge !== undefined) {
      const holder = compact ? null : create('span', 'badge');
      if (holder && !item.disabled) {
        const pill = Badge({
          size: 'sm',
          text: hasReactive(item.badge) ? badge : badge(),
        });
        disposers.push(pill.destroy);
        holder.appendChild(pill.el);
      }
      const spoken = create('span', 'spoken');
      disposers.push(
        bindReactive(hasReactive(item.badge, item.badgeLabel), () => {
          const shown = badge();
          const meaning = (readReactive(item.badgeLabel ?? '') ?? '').trim();
          if (holder) {
            if (item.disabled) holder.textContent = shown;
            holder.hidden = !shown;
            setAttr(holder, 'aria-hidden', meaning ? 'true' : null);
          }
          spoken.textContent = shown && (meaning || (compact ? shown : ''));
        })
      );
      // The spaces keep "Deploys" and "2" two words in the accessible name.
      if (holder) row.append(' ', holder);
      row.append(' ', spoken);
    }

    if (item.disabled) return;
    // Both are shown by the stylesheet alone, which can see where the badges
    // are: the dot when a badge is out of sight, and the words when that badge
    // belongs to a page inside.
    row.append(' ', create('span', 'dot'));
    if (isGroup) {
      const inside = create('span', 'inside');
      inside.textContent = 'Has updates inside';
      row.append(' ', inside);
    }
  }

  function createAnchor(item: SideNavItem, depth: number): HTMLAnchorElement {
    const anchor = create('a', 'link');
    anchor.classList.add('ui-nav-link');
    anchor.dataset.depth = String(depth);
    if (item.disabled) {
      // HTML's placeholder link: no href keeps it inert and out of the tab
      // order, and the role keeps it announced as a (disabled) link.
      anchor.setAttribute('role', 'link');
      anchor.setAttribute('aria-disabled', 'true');
      return anchor;
    }
    anchor.href = item.href as string;
    if (item.target === '_blank') {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      return anchor;
    }
    const prefetch =
      item.prefetch === undefined
        ? 'none'
        : validateEnum<PrefetchStrategy>(
            'SideNav',
            `items[${item.label}].prefetch`,
            item.prefetch,
            PREFETCH_STRATEGIES,
            'none'
          );
    // Always exact for the router: a prefix match would mark every ancestor
    // current too. `syncCurrent` picks the one entry that is.
    bindLink(anchor, prefetch, true);
    return anchor;
  }

  /* ---------------------------------------------------------------- */
  /*  Tree                                                             */
  /* ---------------------------------------------------------------- */

  const hasHref = (item: SideNavItem): boolean =>
    typeof item.href === 'string' && item.href !== '' && isSafeHref(item.href);

  /** Whether an entry leads anywhere, itself or through something under it. */
  const isUsable = (item: SideNavItem | null | undefined): boolean => {
    if (!item || typeof item.label !== 'string' || !item.label.trim()) {
      return false;
    }
    return (
      item.disabled === true ||
      hasHref(item) ||
      (Array.isArray(item.items) && item.items.some(isUsable))
    );
  };

  /** Whether a group is open when nothing but the user has a say in it. */
  const chosenOpen = (group: Group): boolean =>
    savedOpen[group.key] ?? group.defaultOpen;

  function createList(): HTMLUListElement {
    const list = create('ul', 'list');
    // Safari drops the list semantics of an unstyled list without this.
    list.setAttribute('role', 'list');
    return list;
  }

  function buildItem(
    item: SideNavItem,
    parent: Group | null,
    trail: string[],
    depth: number
  ): HTMLLIElement {
    const li = create('li', 'item');
    li.dataset.depth = String(depth);
    const text = item.label.trim();
    const kids =
      !item.disabled && Array.isArray(item.items)
        ? item.items.filter(isUsable)
        : [];

    const row = create('div', 'row');
    li.appendChild(row);

    const badge = badgeOf(item);
    if (item.badge !== undefined && !item.disabled) {
      disposers.push(
        bindReactive(hasReactive(item.badge), () => {
          li.toggleAttribute('data-badge', badge() !== '');
        })
      );
    }

    const isPage = !item.disabled && hasHref(item);
    let anchor: HTMLAnchorElement | null = null;
    if (isPage || item.disabled) {
      anchor = createAnchor(item, depth);
      fillRow(anchor, item, depth, badge, kids.length > 0);
      row.appendChild(anchor);
    }

    const link: Link | null =
      isPage && anchor && item.target !== '_blank'
        ? {
            path: pagePath(item.href as string) ?? '',
            exact: item.exactActive === true,
            anchors: [anchor],
            li,
            group: parent,
          }
        : null;
    if (link?.path) links.push(link);

    if (kids.length === 0) return li;

    if (depth >= MAX_DEPTH && import.meta.env?.DEV) {
      console.warn(
        `[<SideNav>] "${text}" nests deeper than ${MAX_DEPTH + 1} levels, which a menu this narrow cannot show clearly.`
      );
    }
    const path = [...trail, text];
    const groupKey = item.id?.trim() || path.join('/');
    if (seenKeys.has(groupKey) && import.meta.env?.DEV) {
      console.warn(
        `[<SideNav>] Two groups share the key "${groupKey}", so they share one saved state. Give one an \`id\`.`
      );
    }
    seenKeys.add(groupKey);

    const panel = create('div', 'group');
    panel.id = nextUid('ui-side-nav-group');

    const toggle = createButton('toggle');
    toggle.setAttribute('aria-controls', panel.id);
    if (anchor) {
      // A page with pages under it: one control cannot both navigate and
      // expand, so the arrow is a button of its own.
      toggle.setAttribute('aria-label', `${text} submenu`);
      toggle.classList.add('ui-side-nav-control');
    } else {
      toggle.classList.add('ui-side-nav-link');
      toggle.dataset.depth = String(depth);
      fillRow(toggle, item, depth, badge, true);
    }
    const chevron = Icon({
      name: 'chevron-down',
      decorative: true,
      size: 'sm',
    });
    disposers.push(chevron.destroy);
    const chevronHolder = create('span', 'chevron');
    chevronHolder.appendChild(chevron.el);
    toggle.appendChild(chevronHolder);
    row.appendChild(toggle);

    const group: Group = {
      key: groupKey,
      parent,
      li,
      toggle,
      panel,
      trigger: null,
      here: null,
      defaultOpen: item.defaultOpen === true,
      open: false,
    };
    group.open = chosenOpen(group);
    groups.push(group);
    if (link) link.group = group;

    listen(toggle, 'click', () => {
      group.open = !group.open;
      showGroup(group);
      savedOpen[group.key] = group.open;
      writePersistedFlags(key, savedOpen);
    });

    if (depth === 0) {
      const trigger = createButton('trigger');
      trigger.classList.add('ui-side-nav-link');
      trigger.title = text;
      trigger.setAttribute('aria-controls', panel.id);
      trigger.setAttribute('aria-expanded', 'false');
      // Native invoker: with a click handler instead, the press that closes an
      // open popover from outside would open it again.
      trigger.setAttribute('popovertarget', panel.id);
      fillRow(trigger, item, depth, badge, true, true);
      // The current page itself is out of reach inside the closed popover.
      const here = create('span', 'spoken');
      trigger.append(' ', here);
      group.here = here;
      li.appendChild(trigger);
      group.trigger = trigger;

      // The popover starts with the group itself, so its page stays reachable.
      let heading: HTMLElement;
      if (isPage) {
        const twin = createAnchor(item, 1);
        twin.textContent = text;
        link?.anchors.push(twin);
        heading = twin;
      } else {
        heading = document.createElement('p');
        heading.textContent = text;
      }
      heading.classList.add('ui-side-nav-group-title');
      panel.appendChild(heading);

      listen(panel, 'beforetoggle', event => {
        if (event.target !== panel) return;
        if ((event as ToggleEvent).newState === 'open') placePopover(group);
      });
      listen(panel, 'toggle', event => {
        if (event.target !== panel) return;
        const open = (event as ToggleEvent).newState === 'open';
        trigger.setAttribute('aria-expanded', String(open));
        if (open) floating = group;
        else if (floating === group) floating = null;
      });
    }

    const list = createList();
    for (const kid of kids) {
      list.appendChild(buildItem(kid, group, path, depth + 1));
    }
    panel.appendChild(list);
    li.appendChild(panel);
    return li;
  }

  /** Top-level entries, split into one list per section. */
  function buildSections(host: HTMLElement): void {
    const entries = Array.isArray(items) ? items : [];
    let list: HTMLUListElement | null = null;
    let current = '';
    for (const item of entries) {
      if (!isUsable(item)) {
        if (item?.href && !hasHref(item) && import.meta.env?.DEV) {
          console.warn(
            `[<SideNav>] Dropped "${item.label}": unsafe href ${item.href}`
          );
        }
        continue;
      }
      const section =
        typeof item.section === 'string' ? item.section.trim() : '';
      if (!list || (section && section !== current)) {
        list = createList();
        const block = create('div', 'section');
        if (section) {
          const title = create('p', 'section-title');
          title.id = nextUid('ui-side-nav-section');
          title.textContent = section;
          list.setAttribute('aria-labelledby', title.id);
          block.appendChild(title);
          current = section;
        }
        block.appendChild(list);
        host.appendChild(block);
      }
      list.appendChild(buildItem(item, null, [], 0));
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Structure                                                        */
  /* ---------------------------------------------------------------- */

  const nav = document.createElement('nav');
  nav.classList.add('ui-side-nav');
  if (className) nav.classList.add(...className.split(/\s+/).filter(Boolean));
  if (id) nav.id = id;
  nav.setAttribute(
    'aria-label',
    (typeof label === 'string' && label.trim()) || 'Navigation'
  );

  const skip = create('a', 'skip');
  skip.href = `#${skipToContentTarget}`;
  skip.textContent = 'Skip to content';

  const menuId = nextUid('ui-side-nav-menu');
  const bar = create('div', 'bar');
  const openButton = createButton('open', MENU_ICON);
  openButton.setAttribute('aria-label', 'Open menu');
  openButton.setAttribute('aria-controls', menuId);
  openButton.setAttribute('aria-expanded', 'false');
  openButton.setAttribute('popovertarget', menuId);
  bar.appendChild(openButton);
  const barBrand = createBrand();
  if (barBrand) bar.appendChild(barBrand);

  // One menu for both layouts: a drawer (popover) when narrow, and when wide
  // the stylesheet lays the same element out as a column.
  const menu = create('div', 'menu');
  menu.id = menuId;
  menu.setAttribute('popover', 'auto');

  const header = create('div', 'header');
  const menuBrand = createBrand();
  if (menuBrand) header.appendChild(menuBrand);
  const closeButton = createButton('close', CLOSE_ICON);
  closeButton.setAttribute('aria-label', 'Close menu');
  closeButton.setAttribute('popovertarget', menuId);
  closeButton.setAttribute('popovertargetaction', 'hide');
  header.appendChild(closeButton);
  const collapseButton = createButton('collapse', PANEL_ICON);
  if (collapsible) header.appendChild(collapseButton);

  const body = create('div', 'body');
  buildSections(body);
  menu.append(header, body);

  const actions = extractSlot(children.el, 'actions');
  const footer =
    extractSlot(children.el, 'footer') ?? document.createDocumentFragment();
  for (const node of Array.from(children.el.childNodes)) {
    const isText = node.nodeType === Node.TEXT_NODE && node.textContent?.trim();
    if (isText || node.nodeType === Node.ELEMENT_NODE) footer.appendChild(node);
  }
  if (actions || footer.childNodes.length > 0) {
    const foot = create('div', 'foot');
    if (footer.childNodes.length > 0) {
      const slot = captureSlot(create('div', 'footer'), 'footer');
      slot.appendChild(footer);
      foot.appendChild(slot);
    }
    if (actions) {
      const slot = captureSlot(create('div', 'actions'), 'actions');
      slot.appendChild(actions);
      foot.appendChild(slot);
    }
    menu.appendChild(foot);
  }

  nav.append(skip, bar, menu);
  // The bar is sticky, so anchors must clear it. It measures 0 when wide.
  disposers.push(publishHeaderOffset(bar));

  /* ---------------------------------------------------------------- */
  /*  Layout: column, icons or drawer                                  */
  /* ---------------------------------------------------------------- */

  const wideQuery = typeof matchMedia === 'function' ? matchMedia(WIDE) : null;
  const isWide = (): boolean => wideQuery?.matches ?? true;

  // Closing one that is already closed throws; nothing here needs to know.
  const hide = (el: HTMLElement): void => {
    try {
      el.hidePopover();
    } catch {
      /* already closed, or no popover support */
    }
  };

  function showGroup(group: Group): void {
    // As a popover, the browser decides whether it shows.
    const asPopover = group.panel.hasAttribute('popover');
    group.toggle.setAttribute('aria-expanded', String(group.open));
    group.panel.hidden = !group.open && !asPopover;
  }

  function applyLayout(): void {
    const icons = collapsed && isWide();
    nav.toggleAttribute('data-collapsed', collapsed);
    collapseButton.setAttribute(
      'aria-label',
      collapsed ? 'Expand menu' : 'Collapse menu'
    );
    for (const group of groups) {
      if (group.trigger) {
        if (!icons && group.panel.hasAttribute('popover')) hide(group.panel);
        setAttr(group.panel, 'popover', icons ? 'auto' : null);
      }
      showGroup(group);
    }
    for (const item of body.querySelectorAll<HTMLElement>(
      '[data-depth="0"] > .ui-side-nav-row > a'
    )) {
      // Only the pointer needs this: the label stays in the accessible name.
      const name = item.querySelector('.ui-side-nav-label')?.textContent ?? '';
      setAttr(item, 'title', icons ? name : null);
    }
  }

  /**
   * Put a group's popover beside its icon. It hangs from the icon's top edge,
   * or stands on its bottom edge in the lower half of the viewport, so it
   * always has at least half the viewport to grow into.
   */
  function placePopover(group: Group): void {
    if (!group.trigger) return;
    const at = group.trigger.getBoundingClientRect();
    const rtl = getComputedStyle(nav).direction === 'rtl';
    const low = at.top + at.height / 2 > window.innerHeight / 2;
    const start = rtl ? window.innerWidth - at.left : at.right;
    // At least 0: an icon half out of view must not take the popover with it.
    const edge = Math.max(low ? window.innerHeight - at.bottom : at.top, 0);
    group.panel.dataset.side = low ? 'up' : 'down';
    group.panel.style.setProperty('--_side-nav-start', `${start}px`);
    group.panel.style.setProperty('--_side-nav-edge', `${edge}px`);
  }

  // The popover is fixed where its icon was, so it follows when the icon moves,
  // and closes once the icon is out of sight.
  const followTrigger = (event: Event): void => {
    if (!floating?.trigger) return;
    const { panel } = floating;
    // Its own scrolling moves nothing.
    if (event.target === panel) return;
    const at = floating.trigger.getBoundingClientRect();
    const seen = menu.getBoundingClientRect();
    if (
      at.bottom < Math.max(seen.top, 0) ||
      at.top > Math.min(seen.bottom, window.innerHeight)
    ) {
      hide(panel);
      return;
    }
    placePopover(floating);
    // It may be shorter now, with the focused link past its edge.
    const active = document.activeElement;
    if (!active || !panel.contains(active)) return;
    const link = active.getBoundingClientRect();
    const view = panel.getBoundingClientRect();
    if (link.bottom > view.bottom) panel.scrollTop += link.bottom - view.bottom;
    else if (link.top < view.top) panel.scrollTop -= view.top - link.top;
  };
  /** Set while the drawer is open and holds the page behind it. */
  let releasePage: (() => void) | null = null;
  if (typeof window !== 'undefined') {
    listen(window, 'resize', event => {
      followTrigger(event);
      // Closing the popover hands focus back to its icon, which may be past the
      // new edge. Only here: someone scrolling the menu means to move it.
      const active = document.activeElement;
      if (active && groups.some(group => group.trigger === active)) {
        active.scrollIntoView({ block: 'nearest' });
      }
    });
    // Capture, because a scroll inside the menu does not bubble.
    listen(window, 'scroll', followTrigger, true);
    // Tab leaves an auto popover open, over whatever takes focus next.
    listen(document, 'focusin', event => {
      const to = event.target as Element;
      // A dialog opened from the drawer would be covered by it: the drawer is
      // in the top layer. A popover opened from it is not, and stays with it.
      if (releasePage && !menu.contains(to) && !to.closest?.('[popover]')) {
        hide(menu);
      }
      if (!floating) return;
      if (floating.panel.contains(to) || floating.trigger?.contains(to)) return;
      hide(floating.panel);
    });
  }

  /** Close whatever is open over the page. */
  const dismiss = (): void => {
    if (floating) hide(floating.panel);
    hide(menu);
  };

  if (collapsible) {
    listen(collapseButton, 'click', () => {
      collapsed = !collapsed;
      writePersistedFlags(collapsedKey, { collapsed });
      applyLayout();
    });
  }
  if (wideQuery?.addEventListener) {
    listen(wideQuery, 'change', () => {
      dismiss();
      applyLayout();
    });
  }

  // Following a link closes the drawer or popover it was in. Capture phase,
  // because routerLink stops the click; deferred, so navigation goes first.
  listen(
    menu,
    'click',
    event => {
      const target = event.target as Element | null;
      if (!target?.closest?.('a[href]')) return;
      queueMicrotask(dismiss);
    },
    true
  );

  const release = (): void => {
    releasePage?.();
    releasePage = null;
  };
  // Released before the browser closes the drawer, because it then returns
  // focus to the menu button, which cannot take it while inert.
  listen(menu, 'beforetoggle', event => {
    if (event.target !== menu) return;
    if ((event as ToggleEvent).newState !== 'open') release();
  });
  // Held only once the drawer is open: the browser remembers where to return
  // focus while opening, and making the menu button inert first loses it.
  listen(menu, 'toggle', event => {
    if (event.target !== menu) return;
    const open = (event as ToggleEvent).newState === 'open';
    openButton.setAttribute('aria-expanded', String(open));
    if (open && !releasePage) {
      closeButton.focus();
      const releaseInert = inertOutside(menu);
      acquireScrollLock();
      releasePage = () => {
        releaseInert();
        releaseScrollLock();
      };
    }
    // Escape and the close button return focus by themselves. Pressing outside
    // the drawer drops it on the body, unless navigation has moved it since.
    if (!open) {
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (
          (!active || active === document.body) &&
          openButton.isConnected &&
          openButton.getClientRects().length > 0
        ) {
          openButton.focus({ preventScroll: true });
        }
      });
    }
  });
  disposers.push(release);

  /* ---------------------------------------------------------------- */
  /*  Current page                                                     */
  /* ---------------------------------------------------------------- */

  let lastCurrent: Link | null = null;
  let lastPlace: string | null = null;

  /** The entry closest to `path`: the longest one it equals or sits under. */
  function findCurrent(path: string): Link | null {
    let best: Link | null = null;
    for (const link of links) {
      const match =
        path === link.path ||
        (!link.exact && link.path !== '/' && path.startsWith(`${link.path}/`));
      if (match && (!best || link.path.length > best.path.length)) best = link;
    }
    return best;
  }

  /** The groups around an entry, its own included, innermost first. */
  function groupsAround(link: Link | null): Group[] {
    const around: Group[] = [];
    for (let group = link?.group ?? null; group; group = group.parent) {
      around.push(group);
    }
    return around;
  }

  /**
   * The page in the address bar, query included. The router's state cannot
   * stand in for it: that has a placeholder path until the first route lands,
   * and leaves out the app's base path.
   */
  function readPlace(): string {
    if (typeof window === 'undefined' || !window.location) return '';
    const { pathname, search } = window.location;
    return `${normalizePath(pathname)}?${new URLSearchParams(search)}`;
  }

  function syncCurrent(rawPath: string): void {
    const path = normalizePath(rawPath);
    const place = readPlace();
    const current = findCurrent(path);
    // Back, or a navigation from code: no link was pressed to close the menu,
    // and an open drawer keeps the new page inert.
    if (lastPlace !== null && place !== lastPlace) dismiss();
    lastPlace = place;

    for (const link of links) {
      const value =
        link !== current ? null : path === link.path ? 'page' : 'true';
      for (const anchor of link.anchors) {
        setAttr(anchor, 'aria-current', value);
      }
    }
    // The router marks the brand as well. One link is current, and an entry
    // says more than the brand does.
    for (const link of brandLinks) {
      const here = !current && pagePath(link.getAttribute('href') ?? '');
      setAttr(link, 'aria-current', here === path ? 'page' : null);
    }

    if (current === lastCurrent) return;
    const left = groupsAround(lastCurrent);
    const entered = groupsAround(current);
    lastCurrent?.li.removeAttribute('data-current');
    current?.li.setAttribute('data-current', '');
    lastCurrent = current;
    for (const group of left) {
      group.open = chosenOpen(group);
      group.li.removeAttribute('data-current-inside');
      if (group.here) group.here.textContent = '';
    }
    // The current page's own group opens too: arriving on a page that has
    // pages under it should show them.
    for (const group of entered) {
      group.open = true;
      if (group.li !== current?.li) {
        group.li.setAttribute('data-current-inside', '');
      }
      if (group.here) group.here.textContent = 'Contains current page';
    }
    for (const group of new Set([...left, ...entered])) showGroup(group);
  }

  applyLayout();

  let unfollow: (() => void) | null = null;
  const followRouter = (): boolean => {
    const mounted = findRouter();
    if (mounted) {
      // Runs at once, and after each link's own update, so its choice stands.
      unfollow = mounted.state().subscribe(({ path, match }) => {
        // `/` with no match is the placeholder of a router still starting. Its
        // links have just followed it, so mark the page we are on again.
        const starting = match === null && path === '/';
        syncCurrent((starting && globalThis.location?.pathname) || path);
      });
    }
    return unfollow !== null;
  };
  disposers.push(() => unfollow?.());

  if (!followRouter() && typeof window !== 'undefined') {
    const syncFromLocation = (): void =>
      syncCurrent(window.location?.pathname || '/');
    syncFromLocation();
    listen(window, 'popstate', () => {
      if (!unfollow) syncFromLocation();
    });
    // After the router has bound the links here, so its first update precedes ours.
    const stopWaiting = onGlobalRouter(() => {
      if (followRouter()) stopWaiting();
    });
    disposers.push(stopWaiting);
  }

  return {
    el: nav,
    destroy: (): void => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<SideNav>] a disposer threw during teardown', err);
          }
        }
      }
      disposers.length = 0;
      nav.replaceChildren();
    },
  };
}
