/** @codex
{
  "id": "pithy.ui-kit.docs-sidebar",
  "title": "<DocsSidebar> Organism",
  "category": "feature",
  "risk": "medium"
}
*/

import {
  getGlobalRouter,
  routerLink,
  cleanupRouterDirectives,
  PREFETCH_STRATEGIES,
  type PrefetchStrategy,
} from '@pithyjs/router';
import { isSafeHref } from '@pithyjs/shared';

import { Heading } from '../../atoms/content/heading/Heading';
import { Icon } from '../../atoms/content/icon/Icon';
import { Text } from '../../atoms/content/text/Text';
import { nextUid } from '../../shared/common';
import { validateEnum } from '../../shared/section';

/**
 * One entry in the sidebar tree.
 *
 * An entry is a **leaf** when it has an `href` and no `items`, a **group** when
 * it has `items`, and both at once when it has each — a section landing page
 * that also owns children. The both-at-once case renders a link and a separate
 * disclosure button as siblings, because one control cannot both navigate and
 * expand; see the component docs for why that split is required rather than
 * merely preferred.
 */
/** @codexApi {"parent":"pithy.ui-kit.docs-sidebar","name":"DocsSidebarItem","stability":"experimental","signature":"interface DocsSidebarItem"} */
export interface DocsSidebarItem {
  /** Visible label. Also the fallback persistence key — see `id`. */
  label: string;
  /**
   * Destination path. Omit for a pure grouping heading.
   *
   * Matched against the router's path with **exact string equality**, so it
   * must be written the way the router reports it (no trailing slash). Values
   * rejected by `isSafeHref` are dropped and the entry degrades to a group (or
   * is skipped entirely if it has no children).
   */
  href?: string;
  /** Child entries. Presence of this array — even empty — is what makes the entry a group. */
  items?: DocsSidebarItem[];
  /**
   * Stable persistence key for this group's expanded/collapsed state.
   *
   * Defaults to the `/`-joined chain of ancestor labels plus this entry's own
   * label. Set it explicitly to keep a reader's collapsed state across a label
   * rename, or to disambiguate two groups that legitimately share a label path.
   */
  id?: string;
  /** Expanded on first visit, before anything is persisted (default `true`). */
  defaultOpen?: boolean;
  /** Prefetch strategy for this link. Requires a mounted router; default `"none"`. */
  prefetch?: PrefetchStrategy;
}

/** @codexApi {"parent":"pithy.ui-kit.docs-sidebar","name":"DocsSidebarProps","stability":"experimental","signature":"interface DocsSidebarProps"} */
export interface DocsSidebarProps {
  /** The navigation tree. An empty or absent tree renders a hidden, empty `<nav>`. */
  items?: DocsSidebarItem[];
  /**
   * Accessible name for the `<nav>` landmark. Default `"Docs"`.
   *
   * A docs page holds several `<nav>` elements — site header, this sidebar, the
   * table of contents — and the name is what lets a screen-reader user tell
   * them apart in a landmark list, so it is always applied.
   */
  label?: string;
  /** Optional visible title rendered above the tree, as a real `<Heading>`. */
  title?: string;
  /** Heading level for `title`, 1-6. Default `2`. */
  titleLevel?: number;
  /**
   * `localStorage` key for the collapse/expand state.
   *
   * Defaults to `"pithy:docs-sidebar"`. Pass `null` to disable persistence
   * entirely (nothing is read and nothing is written). Two sidebars on one page
   * MUST be given distinct keys, or they will overwrite each other.
   */
  storageKey?: string | null;
  /** Extra class names appended after `ui-docs-sidebar`. */
  class?: string;
  /** `id` for the `<nav>` (useful as a skip-link target). */
  id?: string;
}

/** Default accessible name for the `<nav>` landmark. */
/** @codexApi {"parent":"pithy.ui-kit.docs-sidebar","name":"DEFAULT_DOCS_SIDEBAR_LABEL","stability":"experimental","signature":"'Docs'"} */
export const DEFAULT_DOCS_SIDEBAR_LABEL = 'Docs';

/** Default `localStorage` key for the collapse/expand state. */
/** @codexApi {"parent":"pithy.ui-kit.docs-sidebar","name":"DEFAULT_DOCS_SIDEBAR_STORAGE_KEY","stability":"experimental","signature":"'pithy:docs-sidebar'"} */
export const DEFAULT_DOCS_SIDEBAR_STORAGE_KEY = 'pithy:docs-sidebar';

/** A built group: its controls, its sublist, and its place in the tree. */
interface GroupNode {
  key: string;
  label: string;
  toggle: HTMLButtonElement;
  sublist: HTMLUListElement;
  parent: GroupNode | null;
  /**
   * The authored `defaultOpen`, kept so the BASE expansion state can be
   * recomputed on every route change. Without it, a force-expand could only
   * ever be added, never undone.
   */
  defaultOpen: boolean;
}

/** A built link and the group chain it sits inside. */
interface LinkNode {
  href: string;
  anchor: HTMLAnchorElement;
  /** The group this link's `<li>` belongs to, or `null` at the root. */
  parent: GroupNode | null;
  /** Set when this link is a section landing page — its own group is expanded too. */
  ownGroup: GroupNode | null;
}

/* ------------------------------------------------------------------ */
/*  Persistence                                                        */
/* ------------------------------------------------------------------ */

/**
 * Read the persisted expansion map.
 *
 * Deliberately total: every failure mode degrades to `{}` rather than throwing.
 * The `localStorage` **access itself** is inside the `try`, not just the
 * `getItem` call — some embedders (and Safari with cookies blocked) throw a
 * SecurityError on merely touching `window.localStorage`, so a guard that only
 * wrapped `getItem` would still take the page down.
 *
 * Values are filtered to booleans one by one, so a hand-edited or
 * version-skewed blob contributes whatever entries are still valid instead of
 * poisoning the whole map.
 *
 * Module-local by design: nothing outside this file consumes it, and exporting
 * a helper no caller imports is dead public surface (and a `knip` failure).
 */
function readPersistedState(key: string | null): Record<string, boolean> {
  if (!key || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }
    const out: Record<string, boolean> = {};
    for (const [entryKey, value] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (typeof value === 'boolean') out[entryKey] = value;
    }
    return out;
  } catch {
    // Corrupt JSON, blocked storage, or an exotic embedder. Defaults are a
    // correct sidebar; a thrown error is not.
    return {};
  }
}

/**
 * Persist the expansion map, swallowing every storage failure.
 *
 * `setItem` throws on quota exhaustion and in Safari private mode, and neither
 * is worth failing a navigation click over — the sidebar keeps working, it just
 * forgets across reloads.
 */
function writePersistedState(
  key: string | null,
  state: Record<string, boolean>
): void {
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* Quota, private mode, blocked storage — persistence is best-effort. */
  }
}

/* ------------------------------------------------------------------ */
/*  Tree validation                                                    */
/* ------------------------------------------------------------------ */

/**
 * `true` when an entry would render something a reader can reach.
 *
 * Applied BEFORE any DOM is built, and recursively, so three degenerate shapes
 * are all filtered at the source rather than producing dead chrome:
 * a labelless entry, an entry with neither a usable `href` nor children, and a
 * group whose entire subtree is itself unrenderable (`items: []`, or an array
 * of nothing but rejected entries). Without the recursion that last case ships
 * a disclosure button that expands to an empty list.
 */
/**
 * Memo for {@link isRenderableEntry}, keyed on the entry object.
 *
 * The predicate is recursive — a group is renderable if any descendant is — and
 * `buildList` both calls it per entry AND recurses into the same children, so an
 * unmemoised walk re-validates every node once per ancestor level: O(nodes ×
 * depth) on every mount. A `WeakMap` makes it O(nodes) and holds no entry alive.
 */
type RenderableCache = WeakMap<object, boolean>;

function isRenderableEntry(
  entry: DocsSidebarItem | undefined | null,
  cache: RenderableCache = new WeakMap()
): boolean {
  if (!entry || typeof entry.label !== 'string' || !entry.label.trim()) {
    return false;
  }
  const memo = cache.get(entry);
  if (memo !== undefined) return memo;

  let result: boolean;
  if (typeof entry.href === 'string' && entry.href && isSafeHref(entry.href)) {
    result = true;
  } else {
    result =
      Array.isArray(entry.items) &&
      entry.items.some(child => isRenderableEntry(child, cache));
  }
  cache.set(entry, result);
  return result;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

/**
 * Nested docs navigation: a tree of links whose active entry follows the
 * router and whose groups remember whether the reader left them open.
 *
 * **It is an organism, not a molecule.** It owns state (which groups are
 * expanded), reads and writes `localStorage`, subscribes to the router, and
 * composes `<Heading>`, `<Text>` and `<Icon>` into markup it derives from a
 * data prop rather than from children. It lives in the `navigation` domain
 * because it renders a `<nav>` landmark.
 *
 * **It takes no children and declares no slot** — the tree comes from `items`.
 *
 * ### Keyboard model — WAI-ARIA APG *Disclosure Navigation*, and no third state machine
 *
 * Every control here is a native element in the natural tab order: `<a href>`
 * for navigation, `<button aria-expanded>` for disclosure. Enter and Space are
 * handled by the browser. **This component installs no `keydown` handler at
 * all**, and that is the whole point.
 *
 * Two rival keyboard models already exist in this repo, and both are wrong for
 * a docs sidebar:
 *
 * 1. **`aria-activedescendant` roving** (what `<CommandPalette>` does) requires
 *    a single focus-holding widget — a combobox input — that keeps DOM focus
 *    while a virtual cursor moves. A docs sidebar has no such input; focus
 *    lives on the links themselves. Adopting it would mean inventing a focus
 *    holder that does not exist.
 * 2. **APG treeview** (`role="tree"` / `role="treeitem"` + roving tabindex)
 *    looks like the obvious fit and is the trap. `role="treeitem"` on an
 *    `<a href>` **overrides the implicit `link` role**: every entry would drop
 *    out of the screen-reader links rotor and stop being announced as a link.
 *    APG's own guidance is that site navigation built from real links uses
 *    Disclosure Navigation; treeview is for tree *widgets* (file explorers).
 *    MDN's and APG's own docs sidebars are disclosure navigation.
 *
 * Because every link stays sequentially tabbable there is no single tab stop,
 * so `@pithyjs/core`'s `createRovingTabindex` (which `<Tabs>` uses) is
 * deliberately NOT used — roving tabindex *means* one tab stop, which is the
 * opposite of this pattern.
 *
 * Arrow-key movement is **optional** in APG's Disclosure Navigation pattern and
 * is out of scope here, deliberately, so that no third keyboard state machine
 * enters the codebase. A collapsed subtree is `hidden`, so its links leave the
 * tab order entirely rather than becoming invisible tab stops.
 *
 * ### Active route
 * `aria-current="page"` (not `"location"` — these links leave the current
 * document) is placed on the entry whose `href` equals the router's path
 * **exactly**. With a mounted router that comes from the `routerLink` directive,
 * the same mechanism `<NavLink>` and `<Navbar>` use; with no router the
 * component sets it from `window.location.pathname` and re-syncs on `popstate`.
 * Both paths use one predicate, so the two can never disagree.
 *
 * ### Expansion state and the merge rule
 * On mount, and on every subsequent change of active entry, the ancestor chain
 * of the active link is **force-expanded** — otherwise a reader arriving by
 * deep link would find the page they are on hidden inside a collapsed group.
 * That override wins over both the persisted state and `defaultOpen`, and it is
 * deliberately **not written back**: it is a view decision for the current
 * route, and persisting it would silently erase the reader's own collapse.
 * Only a click on a disclosure button writes to storage.
 *
 * @param props - {@link DocsSidebarProps}
 * @returns The `<nav>` element and its `destroy` teardown.
 *
 * @example A two-level docs tree.
 * ```ts
 * const sidebar = DocsSidebar({
 *   label: 'Documentation',
 *   title: 'Guides',
 *   items: [
 *     { label: 'Introduction', href: '/docs' },
 *     {
 *       label: 'Guides',
 *       href: '/docs/guides',
 *       items: [
 *         { label: 'Installation', href: '/docs/guides/install' },
 *         { label: 'Routing', href: '/docs/guides/routing' },
 *       ],
 *     },
 *   ],
 * });
 * ```
 *
 * @example Two sidebars on one page need distinct keys — or none at all.
 * ```ts
 * DocsSidebar({ items, storageKey: 'docs:api' });
 * DocsSidebar({ items, storageKey: null }); // never touches localStorage
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.docs-sidebar","name":"DocsSidebar","stability":"experimental","signature":"(props?: DocsSidebarProps) => { el: HTMLElement; destroy: () => void }"} */
export function DocsSidebar({
  items,
  label = DEFAULT_DOCS_SIDEBAR_LABEL,
  title,
  titleLevel = 2,
  storageKey = DEFAULT_DOCS_SIDEBAR_STORAGE_KEY,
  class: className,
  id,
}: DocsSidebarProps = {}): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];

  const nav = document.createElement('nav');
  nav.classList.add('ui-docs-sidebar');
  if (className) nav.classList.add(...className.split(/\s+/).filter(Boolean));
  if (id) nav.id = id;

  const trimmedLabel =
    typeof label === 'string' && label.trim()
      ? label.trim()
      : DEFAULT_DOCS_SIDEBAR_LABEL;
  nav.setAttribute('aria-label', trimmedLabel);

  const resolvedStorageKey =
    typeof storageKey === 'string' && storageKey.trim()
      ? storageKey.trim()
      : null;

  // Persisted state is the BASE of the merge; the active route's ancestors are
  // layered on top at sync time and never written back here.
  const persisted = readPersistedState(resolvedStorageKey);

  const groups: GroupNode[] = [];
  const links: LinkNode[] = [];
  const seenKeys = new Set<string>();

  if (typeof title === 'string' && title.trim()) {
    const heading = Heading({
      level: titleLevel,
      text: title.trim(),
      size: 'sm',
      class: 'ui-docs-sidebar-title',
    });
    disposers.push(heading.destroy);
    nav.appendChild(heading.el);
  }

  /**
   * Build one `<ul>` of entries.
   *
   * Recurses depth-first so a group's children exist before its expansion state
   * is applied, and so `groups`/`links` come out in document order — which is
   * what makes "first match wins" a stable rule for the active entry.
   */
  /**
   * One memo per mount. Scoped here rather than module-level so a caller that
   * mutates its `items` between mounts still gets a fresh verdict.
   */
  const renderableCache: RenderableCache = new WeakMap();

  function buildList(
    entries: DocsSidebarItem[],
    parent: GroupNode | null,
    ancestorLabels: string[],
    depth: number
  ): HTMLUListElement {
    const list = document.createElement('ul');
    list.classList.add('ui-docs-sidebar-list');
    if (depth > 0) list.classList.add('ui-docs-sidebar-sublist');
    // Safari/VoiceOver strips list semantics from a `list-style: none` /
    // `display: flex` list, losing the "list, N items" announcement that is the
    // entire reason this is a list and not a stack of links. axe cannot see it.
    // Same fix, same reason, as `.ui-toc-list` and `.ui-navbar-list`.
    list.setAttribute('role', 'list');

    for (const entry of entries) {
      const rawHref = entry && typeof entry.href === 'string' ? entry.href : '';
      const hrefIsSafe = rawHref !== '' && isSafeHref(rawHref);
      if (rawHref !== '' && !hrefIsSafe && import.meta.env?.DEV) {
        console.warn(
          `[<DocsSidebar>] Dropped unsafe href on "${entry?.label}": ${rawHref}`
        );
      }
      if (!isRenderableEntry(entry, renderableCache)) continue;

      const entryLabel = entry.label.trim();
      const href = hrefIsSafe ? rawHref : '';
      const childEntries =
        Array.isArray(entry.items) &&
        entry.items.some(child => isRenderableEntry(child, renderableCache))
          ? entry.items
          : null;
      const isGroup = childEntries !== null;

      const li = document.createElement('li');
      li.classList.add('ui-docs-sidebar-item');
      li.dataset.depth = String(depth);

      let group: GroupNode | null = null;

      if (isGroup) {
        const explicitId = typeof entry.id === 'string' ? entry.id.trim() : '';
        const key = explicitId || [...ancestorLabels, entryLabel].join('/');
        if (seenKeys.has(key) && import.meta.env?.DEV) {
          console.warn(
            `[<DocsSidebar>] Duplicate group key "${key}". Both groups will share one persisted state — give one an explicit \`id\`.`
          );
        }
        seenKeys.add(key);

        const sublistId = nextUid('ui-docs-sidebar-group');
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.classList.add('ui-docs-sidebar-toggle');
        toggle.setAttribute('aria-controls', sublistId);
        toggle.dataset.depth = String(depth);

        group = {
          key,
          label: entryLabel,
          toggle,
          // Assigned immediately below; the recursion needs `group` to exist
          // first so children can name it as their parent.
          sublist: document.createElement('ul'),
          parent,
          defaultOpen: entry.defaultOpen ?? true,
        };

        if (href) {
          // LINK **AND** GROUP — a section landing page that also owns
          // children. Rendered as two sibling controls inside one row, because
          // a single control cannot both navigate and toggle: `<button>` cannot
          // be followed to a URL, and an `<a>` carrying `aria-expanded` would
          // claim to expand something while actually navigating away. Splitting
          // them is the only honest markup, and it is what APG's disclosure
          // navigation example does for the same case.
          const row = document.createElement('div');
          row.classList.add('ui-docs-sidebar-row');

          const anchor = createAnchor(entryLabel, href, entry, depth);
          row.appendChild(anchor);

          // Icon-only, so it needs its own accessible name — the adjacent link
          // text is a separate element and is not borrowed automatically.
          toggle.setAttribute('aria-label', `${entryLabel} submenu`);
          toggle.classList.add('ui-docs-sidebar-toggle-icon');
          appendChevron(toggle);
          row.appendChild(toggle);

          li.appendChild(row);
          links.push({ href, anchor, parent, ownGroup: group });
        } else {
          // Pure group: the button's own text is its accessible name.
          const text = Text({
            as: 'span',
            text: entryLabel,
            size: 'sm',
            weight: 'medium',
            color: 'text',
            class: 'ui-docs-sidebar-toggle-label',
          });
          disposers.push(text.destroy);
          toggle.appendChild(text.el);
          appendChevron(toggle);
          li.appendChild(toggle);
        }

        const sublist = buildList(
          childEntries,
          group,
          [...ancestorLabels, entryLabel],
          depth + 1
        );
        sublist.id = sublistId;
        group.sublist = sublist;
        li.appendChild(sublist);

        groups.push(group);

        applyExpanded(group, baseExpanded(group));
      } else {
        const anchor = createAnchor(entryLabel, href, entry, depth);
        li.appendChild(anchor);
        links.push({ href, anchor, parent, ownGroup: null });
      }

      list.appendChild(li);
    }

    return list;
  }

  /** The disclosure chevron. Decorative, so it never joins the button's name. */
  function appendChevron(toggle: HTMLButtonElement): void {
    const icon = Icon({
      name: 'chevron-down',
      decorative: true,
      size: 'sm',
    });
    disposers.push(icon.destroy);
    const wrapper = document.createElement('span');
    wrapper.classList.add('ui-docs-sidebar-chevron');
    wrapper.appendChild(icon.el);
    toggle.appendChild(wrapper);
  }

  function createAnchor(
    entryLabel: string,
    href: string,
    entry: DocsSidebarItem,
    depth: number
  ): HTMLAnchorElement {
    const anchor = document.createElement('a');
    // `ui-nav-link` is the shared link base <NavLink> and <Navbar> also apply,
    // so a docs link inherits the same reset and active-class contract.
    anchor.classList.add('ui-nav-link', 'ui-docs-sidebar-link');
    anchor.href = href;
    anchor.textContent = entryLabel;
    anchor.dataset.depth = String(depth);

    const prefetchStrategy: PrefetchStrategy =
      entry.prefetch === undefined
        ? 'none'
        : validateEnum<PrefetchStrategy>(
            'DocsSidebar',
            `items[${entryLabel}].prefetch`,
            entry.prefetch,
            PREFETCH_STRATEGIES,
            'none'
          );

    // Tagged unconditionally so a router mounted AFTER this sidebar is built
    // still binds the link via setGlobalRouter → bindExistingRouterLinks.
    // `exact-match` is an attribute (its presence is the flag) so that late
    // binding agrees with the eager binding below on which link is current.
    anchor.setAttribute('data-router-link', '');
    anchor.setAttribute('data-prefetch', prefetchStrategy);
    anchor.setAttribute('exact-match', '');

    disposers.push(() => cleanupRouterDirectives(anchor));

    if (router) {
      anchor.setAttribute('data-router-bound', 'true');
      routerLink(anchor, router, {
        exactMatch: true,
        prefetch: prefetchStrategy,
      });
    }

    return anchor;
  }

  /** Reflect a group's expansion into the DOM. Collapsed subtrees are `hidden`,
   *  so their links leave the tab order rather than becoming invisible stops. */
  /**
   * Expansion a group has when no active route is influencing it: the reader's
   * persisted choice, else the authored default, else open.
   */
  function baseExpanded(group: GroupNode): boolean {
    return persisted[group.key] ?? group.defaultOpen;
  }

  function applyExpanded(group: GroupNode, open: boolean): void {
    group.toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    group.sublist.hidden = !open;
  }

  // Resolved once, before any anchor is built. The router may legitimately not
  // exist yet (a sidebar rendered by the app shell before `router.mount()`),
  // which is why every anchor is tagged for late binding regardless.
  const router = (() => {
    try {
      return getGlobalRouter();
    } catch {
      return null;
    }
  })();

  const safeItems = Array.isArray(items) ? items : [];
  const rootList =
    safeItems.length > 0 ? buildList(safeItems, null, [], 0) : null;

  if (rootList && rootList.childElementCount > 0) {
    nav.appendChild(rootList);
  } else {
    // An empty sidebar is a named landmark that leads nowhere. `hidden`
    // resolves to `display: none`, removing it from layout AND from the
    // accessibility tree, so it holds no space in the caller's column. The
    // element is still returned so `{ el, destroy }` holds and the caller can
    // mount it unconditionally.
    nav.hidden = true;
    nav.setAttribute('data-empty', 'true');
  }

  /* ---------------------------------------------------------------- */
  /*  Disclosure                                                       */
  /* ---------------------------------------------------------------- */

  for (const group of groups) {
    const onToggleClick = (): void => {
      const open = group.toggle.getAttribute('aria-expanded') !== 'true';
      applyExpanded(group, open);
      // ONLY a deliberate click writes through. The force-expand below must not,
      // or arriving at a deep link would permanently erase the reader's collapse.
      persisted[group.key] = open;
      writePersistedState(resolvedStorageKey, persisted);
    };
    group.toggle.addEventListener('click', onToggleClick);
    disposers.push(() =>
      group.toggle.removeEventListener('click', onToggleClick)
    );
  }

  /* ---------------------------------------------------------------- */
  /*  Active route                                                     */
  /* ---------------------------------------------------------------- */

  /**
   * `undefined` until the first sync, so the initial route always applies the
   * force-expand even when it resolves to "no active entry".
   */
  let lastActiveHref: string | null | undefined;

  function syncActive(path: string): void {
    // Exact equality, matching `routerLink`'s own `exactMatch` predicate
    // character for character. Normalising on one side only would let the two
    // disagree, and the disagreement would show up as an expanded group with no
    // `aria-current` anywhere — a state no test would obviously catch.
    const active = links.find(link => link.href === path) ?? null;

    if (!router) {
      // No router: nobody else is managing `aria-current`, so we do. With a
      // router, `routerLink` owns it and writing it here would double up.
      for (const link of links) {
        const isActive = link === active;
        link.anchor.classList.toggle('router-link-active', isActive);
        if (isActive) link.anchor.setAttribute('aria-current', 'page');
        else link.anchor.removeAttribute('aria-current');
      }
    }

    const activeHref = active ? active.href : null;
    if (activeHref === lastActiveHref) return;
    lastActiveHref = activeHref;

    // Reset to the BASE state before layering the active chain on top.
    //
    // The force-expand is an overlay, not a latch. Only ever adding to it meant
    // a group opened because it was once on the active chain stayed open for
    // the rest of the mount — navigating away never gave the reader their own
    // collapse back, and only a reload restored it. That was an extra,
    // undocumented precedence rule on top of the one this component describes.
    //
    // Re-reading `persisted` is what makes this safe: a manual toggle writes
    // there, so the reader's own choice survives the reset, while a forced
    // expansion (which is deliberately never persisted) does not.
    for (const group of groups) {
      applyExpanded(group, baseExpanded(group));
      delete group.toggle.dataset.activeWithin;
    }

    if (!active) return;

    // Force-expand the chain, plus the active entry's OWN group when it is a
    // section landing page — landing on a section and finding its contents
    // collapsed is the exact confusion this rule exists to prevent.
    let cursor: GroupNode | null = active.ownGroup ?? active.parent;
    while (cursor) {
      applyExpanded(cursor, true);
      cursor.toggle.dataset.activeWithin = 'true';
      cursor = cursor.parent;
    }
  }

  if (router) {
    // `Signal.subscribe` fires immediately with the current value, so this is
    // both the initial sync and the subscription.
    const unsubscribe = router.state().subscribe(state => {
      syncActive(state.path);
    });
    disposers.push(unsubscribe);
  } else if (typeof window !== 'undefined') {
    // No-router fallback, same shape as <Navbar>'s: correct for a static page
    // and for browser back/forward. It cannot see SPA navigations, which is
    // precisely why every anchor is tagged `data-router-link` — once a router
    // mounts, `bindExistingRouterLinks` takes over `aria-current`.
    syncActive(window.location?.pathname || '/');
    const onPopState = (): void => {
      syncActive(window.location?.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    disposers.push(() => window.removeEventListener('popstate', onPopState));

    // LATE-MOUNTED ROUTER.
    //
    // `router` is resolved once, at construction, and the docstring explicitly
    // supports being built before `router.mount()` — so this branch also runs
    // for a sidebar that is about to get one. Once it mounts,
    // `bindExistingRouterLinks` takes over `aria-current`, but a pushState
    // navigation fires no `popstate`, so the listener above never runs again
    // and EXPANSION goes stale. Navigating into a collapsed group then leaves
    // that group `hidden` — the active link is not merely un-highlighted, it is
    // invisible.
    //
    // `aria-current` is the signal that the active link changed, whoever set
    // it, so it is observed directly rather than guessing when a router
    // appeared. This cannot feed itself: the work it triggers never writes
    // `aria-current` while a router owns it, and the `lastActiveHref` guard
    // stops a no-op re-entry either way.
    if (typeof MutationObserver !== 'undefined') {
      const currentObserver = new MutationObserver(() => {
        // Prefer a marked link that is NOT the one we last synced. During the
        // hand-over the old attribute can still be present for a tick, and
        // taking the first match would keep returning the stale entry and never
        // re-sync.
        const marked = links.filter(
          link => link.anchor.getAttribute('aria-current') === 'page'
        );
        const moved =
          marked.find(link => link.href !== lastActiveHref) ?? marked[0];
        if (moved && moved.href !== lastActiveHref) syncActive(moved.href);
      });
      currentObserver.observe(nav, {
        subtree: true,
        attributes: true,
        attributeFilter: ['aria-current'],
      });
      disposers.push(() => currentObserver.disconnect());
    }
  }

  return {
    el: nav,
    // Drain every disposer even if one throws — a throwing listener removal
    // must not strand the router subscription. Idempotent: the array is
    // emptied, so a second call is a no-op.
    destroy: (): void => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error(
              '[<DocsSidebar>] a disposer threw during teardown',
              err
            );
          }
        }
      }
      disposers.length = 0;
      groups.length = 0;
      links.length = 0;
      nav.replaceChildren();
    },
  };
}
