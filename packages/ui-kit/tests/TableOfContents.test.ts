// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { axe } from 'vitest-axe';
import {
  TableOfContents,
  type TableOfContentsProps,
} from '../src/organisms/navigation/TableOfContents';
import { slugifyHeadingText, uniqueHeadingId } from '../src/shared/section';
import { Prose } from '../src/atoms/content/prose/Prose';

/* ------------------------------------------------------------------ */
/*  Environment stubs                                                  */
/*  No shared IntersectionObserver stub exists in this package — every */
/*  consumer declares its own (mirrors tests/entrance.test.ts). It is  */
/*  installed per-test rather than at module scope because afterEach   */
/*  calls vi.unstubAllGlobals(), which would otherwise tear it down    */
/*  after the first test and leave every later one observer-less.      */
/* ------------------------------------------------------------------ */

let observerCallback: IntersectionObserverCallback | undefined;
const mockObserve = vi.fn();
const mockDisconnect = vi.fn();

function stubIntersectionObserver(): void {
  vi.stubGlobal(
    'IntersectionObserver',
    vi.fn(
      (cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) => {
        observerCallback = cb;
        return {
          observe: mockObserve,
          disconnect: mockDisconnect,
          root: null,
          rootMargin: String(opts?.rootMargin ?? ''),
          thresholds: [0],
          takeRecords: () => [],
        };
      }
    )
  );
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const destroyers: Array<() => void> = [];

/** Flush the queueMicrotask-deferred observe() call. */
async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
}

/**
 * Build a scrollable article of headings.
 *
 * Attached to the document by default; pass `attach: false` to exercise the
 * detached case, where the `document.getElementById` de-dup channel is blind.
 * `spec` entries are `[level, text]` (optionally `[level, text, id]`).
 */
function buildDoc(
  spec: Array<[number, string] | [number, string, string]>,
  { containerClass = 'u-prose', attach = true } = {}
): HTMLElement {
  const article = document.createElement('article');
  article.className = containerClass;
  for (const [level, text, id] of spec) {
    const h = document.createElement(`h${level}`);
    h.textContent = text;
    if (id) h.id = id;
    article.appendChild(h);
    const p = document.createElement('p');
    p.textContent = 'body';
    article.appendChild(p);
  }
  if (attach) document.body.appendChild(article);
  return article;
}

function render(props: TableOfContentsProps = {}) {
  const container = document.createElement('div');
  const result = TableOfContents(props);
  container.appendChild(result.el);
  document.body.appendChild(container);
  destroyers.push(result.destroy);
  return { ...result, container };
}

const links = (nav: HTMLElement): HTMLAnchorElement[] =>
  Array.from(nav.querySelectorAll<HTMLAnchorElement>('a.ui-toc-link'));

const activeLink = (nav: HTMLElement): HTMLAnchorElement | null =>
  nav.querySelector<HTMLAnchorElement>('a[aria-current="location"]');

/**
 * Synthesise an IntersectionObserverEntry batch and fire the observer.
 *
 * Also stubs each target's `getBoundingClientRect` to agree with the `top` being
 * reported. `resolveActive()` re-measures live geometry before classifying —
 * observer samples are taken as a heading crosses y=0, which is behind a sticky
 * header — and jsdom reports every rect as 0, so without this the synthetic
 * positions would be overwritten with zeroes the moment they are read.
 */
function fire(
  entries: Array<{ target: Element; isIntersecting: boolean; top?: number }>
): void {
  if (!observerCallback) throw new Error('observer callback never registered');
  for (const e of entries) {
    const top = e.top ?? 0;
    (
      e.target as unknown as { getBoundingClientRect: () => DOMRect }
    ).getBoundingClientRect = () =>
      ({ top, bottom: top + 20, height: 20 }) as DOMRect;
  }
  observerCallback(
    entries.map(e => ({
      target: e.target,
      isIntersecting: e.isIntersecting,
      intersectionRatio: e.isIntersecting ? 1 : 0,
      boundingClientRect: { top: e.top ?? 0 } as DOMRectReadOnly,
      intersectionRect: {} as DOMRectReadOnly,
      rootBounds: null,
      time: 0,
    })) as unknown as IntersectionObserverEntry[],
    {} as IntersectionObserver
  );
}

/**
 * Property descriptors clobbered by `setScrollGeometry`, restored in afterEach.
 * Without this the faked geometry leaks into every later test in the file.
 */
const savedDescriptors: Array<
  [object, string, PropertyDescriptor | undefined]
> = [];

function redefine(target: object, prop: string, get: () => number): void {
  if (!savedDescriptors.some(([t, p]) => t === target && p === prop)) {
    savedDescriptors.push([
      target,
      prop,
      Object.getOwnPropertyDescriptor(target, prop),
    ]);
  }
  Object.defineProperty(target, prop, { configurable: true, get });
}

/**
 * Same descriptor bookkeeping as {@link redefine}, for a plain value rather than
 * a getter — used for prototype methods jsdom does not implement.
 */
function redefineValue(target: object, prop: string, value: unknown): void {
  if (!savedDescriptors.some(([t, p]) => t === target && p === prop)) {
    savedDescriptors.push([
      target,
      prop,
      Object.getOwnPropertyDescriptor(target, prop),
    ]);
  }
  Object.defineProperty(target, prop, {
    configurable: true,
    writable: true,
    value,
  });
}

function restoreGeometry(): void {
  for (const [target, prop, descriptor] of savedDescriptors) {
    if (descriptor) Object.defineProperty(target, prop, descriptor);
    else delete (target as Record<string, unknown>)[prop];
  }
  savedDescriptors.length = 0;
}

/** Pretend the document is `scrollHeight` tall inside an `innerHeight` viewport. */
function setScrollGeometry(opts: {
  scrollY: number;
  innerHeight: number;
  scrollHeight: number;
}): void {
  redefine(window, 'scrollY', () => opts.scrollY);
  redefine(window, 'innerHeight', () => opts.innerHeight);
  redefine(document.documentElement, 'scrollHeight', () => opts.scrollHeight);
}

beforeEach(() => {
  document.body.innerHTML = '';
  destroyers.length = 0;
  observerCallback = undefined;
  mockObserve.mockClear();
  mockDisconnect.mockClear();
  stubIntersectionObserver();
  // The component coalesces scroll/resize through rAF. Run the frame inline so
  // the scroll assertions stay synchronous and exact — the coalescing itself is
  // asserted separately, with a deferred stub.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  (globalThis as Record<string, unknown>).__pithyComponentContext = undefined;
  (globalThis as Record<string, unknown>).__pithyProjectedChildren = undefined;
  // jsdom does not implement scrollIntoView — the component guards for it, and
  // the click tests need a spy-able one. Installed through the same descriptor
  // channel as the faked geometry so afterEach puts the prototype back: a bare
  // assignment is a PROTOTYPE MUTATION, not a Vitest mock, so neither
  // restoreAllMocks nor unstubAllGlobals would undo it and it would leak into
  // every later test sharing this environment.
  redefineValue(Element.prototype, 'scrollIntoView', vi.fn());
});

afterEach(() => {
  destroyers.forEach(d => d());
  destroyers.length = 0;
  document.body.innerHTML = '';
  (globalThis as Record<string, unknown>).__pithyComponentContext = undefined;
  (globalThis as Record<string, unknown>).__pithyProjectedChildren = undefined;
  restoreGeometry();
  vi.restoreAllMocks();
  // restoreAllMocks does NOT undo stubGlobal — without this the faked
  // matchMedia / rAF / IntersectionObserver leak into every later test.
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/* ------------------------------------------------------------------ */
/*  slugifyHeadingText                                                 */
/* ------------------------------------------------------------------ */

describe('slugifyHeadingText', () => {
  it('lowercases and hyphenates words', () => {
    expect(slugifyHeadingText('Getting Started')).toBe('getting-started');
  });

  it('collapses runs of punctuation and whitespace into a single hyphen', () => {
    expect(slugifyHeadingText('  Signals  &&  Effects!! ')).toBe(
      'signals-effects'
    );
  });

  it('falls back to "section" for empty text', () => {
    expect(slugifyHeadingText('')).toBe('section');
    expect(slugifyHeadingText('   ')).toBe('section');
  });

  it('falls back to "section" for punctuation-only text', () => {
    expect(slugifyHeadingText('!!! ??? ...')).toBe('section');
    expect(slugifyHeadingText('—')).toBe('section');
  });

  it('strips diacritics from latin text', () => {
    expect(slugifyHeadingText('Café Ünïcode')).toBe('cafe-unicode');
  });

  it('preserves non-latin letters rather than erasing the whole heading', () => {
    expect(slugifyHeadingText('日本語の見出し')).toBe('日本語の見出し');
    expect(slugifyHeadingText('Привет мир')).toBe('привет-мир');
  });

  it('prefixes a leading digit so the slug is a valid CSS selector fragment', () => {
    expect(slugifyHeadingText('2024 Release Notes')).toBe(
      'section-2024-release-notes'
    );
    expect(slugifyHeadingText('1')).toBe('section-1');
  });

  it('truncates very long text and never leaves a trailing hyphen', () => {
    const long =
      'The quick brown fox jumps over the lazy dog and then keeps on running far past the horizon';
    const slug = slugifyHeadingText(long);
    expect(slug.length).toBeLessThanOrEqual(64);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug.startsWith('the-quick-brown-fox')).toBe(true);
  });

  it('honours an explicit maxLength', () => {
    expect(
      slugifyHeadingText('alpha beta gamma delta', 10).length
    ).toBeLessThanOrEqual(10);
  });
});

/* ------------------------------------------------------------------ */
/*  uniqueHeadingId                                                    */
/* ------------------------------------------------------------------ */

describe('uniqueHeadingId', () => {
  it('returns the base slug when nothing collides', () => {
    expect(uniqueHeadingId('intro', new Set(), document)).toBe('intro');
  });

  it('de-duplicates against previously generated slugs', () => {
    const used = new Set<string>();
    expect(uniqueHeadingId('intro', used, document)).toBe('intro');
    expect(uniqueHeadingId('intro', used, document)).toBe('intro-2');
    expect(uniqueHeadingId('intro', used, document)).toBe('intro-3');
  });

  it('de-duplicates against ids already present in the document', () => {
    const stray = document.createElement('div');
    stray.id = 'intro';
    document.body.appendChild(stray);
    expect(uniqueHeadingId('intro', new Set(), document)).toBe('intro-2');
  });

  it('works without a document (SSR / detached trees)', () => {
    const used = new Set<string>(['intro']);
    expect(uniqueHeadingId('intro', used, null)).toBe('intro-2');
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — structure                                        */
/* ------------------------------------------------------------------ */

describe('TableOfContents — structure', () => {
  // @codex:example pithy.ui-kit.table-of-contents
  it('renders a named <nav> containing a real list of anchors', () => {
    buildDoc([
      [2, 'Introduction'],
      [2, 'Usage'],
    ]);
    const { el } = render();
    expect(el.tagName).toBe('NAV');
    expect(el.getAttribute('aria-label')).toBe('On this page');
    const list = el.querySelector('ul.ui-toc-list')!;
    expect(list).toBeTruthy();
    expect(list.children).toHaveLength(2);
    expect(Array.from(list.children).every(c => c.tagName === 'LI')).toBe(true);
    expect(links(el).map(a => a.getAttribute('href'))).toEqual([
      '#introduction',
      '#usage',
    ]);
    expect(links(el).map(a => a.textContent)).toEqual([
      'Introduction',
      'Usage',
    ]);
  });

  // axe does NOT flag a list that lost its semantics to `list-style: none` or
  // `display: flex`, so this has to be asserted directly.
  it('sets role="list" on the root list AND every nested sublist', () => {
    buildDoc([
      [2, 'Alpha'],
      [3, 'Alpha One'],
      [2, 'Beta'],
      [3, 'Beta One'],
    ]);
    const { el } = render();
    const lists = Array.from(el.querySelectorAll('ul'));
    expect(lists).toHaveLength(3); // root + one sublist per h2
    for (const list of lists) {
      expect(list.getAttribute('role')).toBe('list');
    }
    expect(el.querySelectorAll('ul.ui-toc-sublist')).toHaveLength(2);
  });

  it('accepts a custom accessible name', () => {
    buildDoc([[2, 'A']]);
    const { el } = render({ label: 'Contents' });
    expect(el.getAttribute('aria-label')).toBe('Contents');
  });

  it('appends extra classes and an id', () => {
    buildDoc([[2, 'A']]);
    const { el } = render({ class: 'u-mt-md extra', id: 'page-toc' });
    expect(el.classList.contains('ui-toc')).toBe(true);
    expect(el.classList.contains('u-mt-md')).toBe(true);
    expect(el.classList.contains('extra')).toBe(true);
    expect(el.id).toBe('page-toc');
  });

  it('accepts the container as a selector, an element, or a getter', () => {
    const article = buildDoc([[2, 'Alpha']], { containerClass: 'docs-body' });
    expect(links(render({ container: '.docs-body' }).el)).toHaveLength(1);
    expect(links(render({ container: article }).el)).toHaveLength(1);
    expect(links(render({ container: () => article }).el)).toHaveLength(1);
  });

  it('defaults to the <Prose> container (.u-prose)', () => {
    buildDoc([[2, 'Alpha']]);
    expect(links(render().el)).toHaveLength(1);
  });

  // Pins the coupling with the REAL component rather than with a hand-rolled
  // `.u-prose` fixture: if <Prose> ever stopped applying that utility, the
  // default container would silently match nothing and every ToC on every docs
  // page would render empty.
  it('finds the headings of a real <Prose> document through the default selector', () => {
    const prose = Prose({ as: 'article' });
    destroyers.push(prose.destroy);
    const h2 = document.createElement('h2');
    h2.textContent = 'Signals';
    const h3 = document.createElement('h3');
    h3.textContent = 'Effects';
    prose.el.append(h2, h3);
    document.body.appendChild(prose.el);

    const { el } = render();
    expect(links(el).map(a => a.textContent)).toEqual(['Signals', 'Effects']);
    expect(h2.id).toBe('signals');
    expect(el.querySelector('.ui-toc-sublist a')!.textContent).toBe('Effects');
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — heading ids                                      */
/* ------------------------------------------------------------------ */

describe('TableOfContents — heading ids', () => {
  it('never clobbers an id the heading already has', () => {
    const article = buildDoc([[2, 'Introduction', 'custom-anchor']]);
    const { el } = render();
    expect(article.querySelector('h2')!.id).toBe('custom-anchor');
    expect(links(el)[0].getAttribute('href')).toBe('#custom-anchor');
  });

  it('assigns a generated slug to headings that have none', () => {
    const article = buildDoc([[2, 'Fine-Grained Reactivity']]);
    render();
    expect(article.querySelector('h2')!.id).toBe('fine-grained-reactivity');
  });

  it('de-duplicates repeated heading text', () => {
    buildDoc([
      [2, 'Options'],
      [2, 'Options'],
      [2, 'Options'],
    ]);
    const { el } = render();
    expect(links(el).map(a => a.getAttribute('href'))).toEqual([
      '#options',
      '#options-2',
      '#options-3',
    ]);
  });

  it('de-duplicates against ids that already exist elsewhere in the document', () => {
    const stray = document.createElement('div');
    stray.id = 'usage';
    document.body.appendChild(stray);
    buildDoc([[2, 'Usage']]);
    const { el } = render();
    expect(links(el)[0].getAttribute('href')).toBe('#usage-2');
    expect(stray.id).toBe('usage');
  });

  it('reuses the ids a previous table of contents assigned to the same article', () => {
    buildDoc([
      [2, 'Options'],
      [2, 'Options'],
      [3, 'Nested'],
    ]);
    const first = render();
    const firstHrefs = links(first.el).map(a => a.getAttribute('href'));

    // A second ToC over the same article must find the ids already assigned and
    // reuse them verbatim — not re-slug (which would collide) and not append a
    // fresh -2/-3 suffix (which would point every link at nothing).
    const second = render();
    expect(links(second.el).map(a => a.getAttribute('href'))).toEqual(
      firstHrefs
    );
    expect(firstHrefs).toEqual(['#options', '#options-2', '#nested']);
  });

  it('de-duplicates inside a container detached from the document', () => {
    // getElementById cannot see a detached tree, so the `used` set is the ONLY
    // de-dup channel here. If it were dropped, both headings would take #alpha
    // and the second link would be dead once the article was mounted.
    const article = buildDoc(
      [
        [2, 'Alpha'],
        [2, 'Alpha'],
      ],
      { attach: false }
    );
    expect(article.isConnected).toBe(false);

    const { el } = render({ container: article });
    expect(links(el).map(a => a.getAttribute('href'))).toEqual([
      '#alpha',
      '#alpha-2',
    ]);
    const ids = Array.from(article.querySelectorAll('h2')).map(h => h.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('generates usable ids for empty, punctuation-only and unicode headings', () => {
    buildDoc([
      [2, ''],
      [2, '???'],
      [2, '日本語'],
      [2, '2024 in review'],
    ]);
    const { el } = render();
    expect(links(el).map(a => a.getAttribute('href'))).toEqual([
      '#section',
      '#section-2',
      '#日本語',
      '#section-2024-in-review',
    ]);
  });

  it('truncates ids generated from very long headings', () => {
    buildDoc([
      [
        2,
        'A heading so long that nobody would ever reasonably want it to become the entire fragment identifier of the page',
      ],
    ]);
    const { el } = render();
    const href = links(el)[0].getAttribute('href')!;
    expect(href.length).toBeLessThanOrEqual(65); // '#' + 64
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — nesting                                          */
/* ------------------------------------------------------------------ */

describe('TableOfContents — nesting', () => {
  // @codex:example pithy.ui-kit.table-of-contents
  it('nests h3 entries inside the preceding h2 item', () => {
    const { el } =
      (buildDoc([
        [2, 'Alpha'],
        [3, 'Alpha One'],
        [3, 'Alpha Two'],
        [2, 'Beta'],
        [3, 'Beta One'],
      ]),
      render());

    const root = el.querySelector('ul.ui-toc-list')!;
    expect(root.children).toHaveLength(2);

    const alpha = root.children[0];
    const nested = alpha.querySelector('ul')!;
    expect(nested).toBeTruthy();
    expect(nested.children).toHaveLength(2);
    expect(
      Array.from(nested.querySelectorAll('a')).map(a => a.textContent)
    ).toEqual(['Alpha One', 'Alpha Two']);

    const beta = root.children[1];
    expect(beta.querySelectorAll('ul > li')).toHaveLength(1);
  });

  it('promotes an orphan h3 that precedes any h2 to the top level', () => {
    buildDoc([
      [3, 'Orphan'],
      [2, 'Alpha'],
      [3, 'Alpha One'],
    ]);
    const { el } = render();
    const root = el.querySelector('ul.ui-toc-list')!;
    expect(root.children).toHaveLength(2);
    expect(root.children[0].querySelector('a')!.textContent).toBe('Orphan');
    expect(root.children[0].querySelector('ul')).toBeNull();
    expect(root.children[1].querySelectorAll('ul > li')).toHaveLength(1);
  });

  it('respects minLevel / maxLevel', () => {
    buildDoc([
      [1, 'Title'],
      [2, 'Alpha'],
      [3, 'Alpha One'],
      [4, 'Too deep'],
    ]);
    const { el } = render({ minLevel: 1, maxLevel: 2 });
    expect(links(el).map(a => a.textContent)).toEqual(['Title', 'Alpha']);
    const root = el.querySelector('ul.ui-toc-list')!;
    expect(root.children).toHaveLength(1); // Alpha nested under Title
  });

  it('records the source heading level on each link', () => {
    buildDoc([
      [2, 'Alpha'],
      [3, 'Alpha One'],
    ]);
    const { el } = render();
    expect(links(el).map(a => a.dataset.level)).toEqual(['2', '3']);
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — empty                                            */
/* ------------------------------------------------------------------ */

describe('TableOfContents — empty', () => {
  it('renders a hidden, list-less nav when the container has no headings', () => {
    buildDoc([]);
    const { el } = render();
    expect(el.tagName).toBe('NAV');
    expect(el.hidden).toBe(true);
    expect(el.getAttribute('data-empty')).toBe('true');
    expect(el.querySelector('ul')).toBeNull();
  });

  it('renders the empty nav (and DEV-warns) when the container is missing', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = render({ container: '.does-not-exist' });
    expect(el.hidden).toBe(true);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('[<TableOfContents>]')
    );
    spy.mockRestore();
  });

  it('never creates an observer when there is nothing to observe', async () => {
    buildDoc([]);
    render();
    await flushMicrotasks();
    expect(mockObserve).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — scroll-spy                                       */
/* ------------------------------------------------------------------ */

describe('TableOfContents — scroll-spy', () => {
  function spyDoc() {
    const article = buildDoc([
      [2, 'Alpha'],
      [2, 'Beta'],
      [2, 'Gamma'],
    ]);
    const headings = Array.from(article.querySelectorAll('h2'));
    setScrollGeometry({ scrollY: 0, innerHeight: 600, scrollHeight: 4000 });
    const handle = render();
    return { article, headings, ...handle };
  }

  it('observes every heading (deferred to a microtask)', async () => {
    const { headings } = spyDoc();
    expect(mockObserve).not.toHaveBeenCalled();
    await flushMicrotasks();
    expect(mockObserve).toHaveBeenCalledTimes(3);
    expect(mockObserve.mock.calls.map(c => c[0])).toEqual(headings);
  });

  // @codex:example pithy.ui-kit.table-of-contents
  it('marks the intersecting heading as the current location', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    fire([{ target: headings[1], isIntersecting: true }]);
    expect(activeLink(el)!.textContent).toBe('Beta');
    expect(activeLink(el)!.getAttribute('aria-current')).toBe('location');
  });

  it('picks the topmost heading when several intersect at once', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    // Entries deliberately out of document order.
    fire([
      { target: headings[2], isIntersecting: true },
      { target: headings[0], isIntersecting: true },
      { target: headings[1], isIntersecting: true },
    ]);
    expect(activeLink(el)!.textContent).toBe('Alpha');
  });

  it('keeps exactly one link marked current at a time', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    fire([{ target: headings[0], isIntersecting: true }]);
    fire([
      { target: headings[0], isIntersecting: false, top: -10 },
      { target: headings[1], isIntersecting: true },
    ]);
    expect(el.querySelectorAll('[aria-current]')).toHaveLength(1);
    expect(activeLink(el)!.textContent).toBe('Beta');
  });

  it('resolves rapid successive batches deterministically — last write wins', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    fire([{ target: headings[0], isIntersecting: true }]);
    fire([
      { target: headings[0], isIntersecting: false, top: -10 },
      { target: headings[1], isIntersecting: true },
    ]);
    fire([
      { target: headings[1], isIntersecting: false, top: -10 },
      { target: headings[2], isIntersecting: true },
    ]);
    fire([{ target: headings[2], isIntersecting: false, top: -10 }]);
    // Nothing intersects; the last heading scrolled past the top stays current.
    expect(activeLink(el)!.textContent).toBe('Gamma');
  });

  it('falls back to the last heading above the viewport when none intersect', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    fire([
      { target: headings[0], isIntersecting: false, top: -400 },
      { target: headings[1], isIntersecting: false, top: -100 },
      { target: headings[2], isIntersecting: false, top: 900 },
    ]);
    expect(activeLink(el)!.textContent).toBe('Beta');
  });

  it('falls back to the first heading before any heading is reached', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    fire([
      { target: headings[0], isIntersecting: false, top: 800 },
      { target: headings[1], isIntersecting: false, top: 1200 },
    ]);
    expect(activeLink(el)!.textContent).toBe('Alpha');
  });

  it('activates the final heading once the page bottoms out', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    fire([{ target: headings[0], isIntersecting: true }]);
    expect(activeLink(el)!.textContent).toBe('Alpha');

    setScrollGeometry({ scrollY: 3400, innerHeight: 600, scrollHeight: 4000 });
    window.dispatchEvent(new Event('scroll'));
    expect(activeLink(el)!.textContent).toBe('Gamma');
  });

  it('does not force the final heading on a page shorter than the viewport', async () => {
    const article = buildDoc([
      [2, 'Alpha'],
      [2, 'Beta'],
    ]);
    const headings = Array.from(article.querySelectorAll('h2'));
    // scrollHeight <= innerHeight → nothing to scroll, so "at the bottom" is
    // meaningless and must not hijack the active entry.
    setScrollGeometry({ scrollY: 0, innerHeight: 800, scrollHeight: 700 });
    const { el } = render();
    await flushMicrotasks();
    fire([
      { target: headings[0], isIntersecting: true },
      { target: headings[1], isIntersecting: true },
    ]);
    window.dispatchEvent(new Event('scroll'));
    expect(activeLink(el)!.textContent).toBe('Alpha');
  });

  it('coalesces a burst of scroll events into a single animation frame', async () => {
    const raf = vi.fn().mockReturnValue(7);
    vi.stubGlobal('requestAnimationFrame', raf);

    const { headings } = spyDoc();
    await flushMicrotasks();
    fire([{ target: headings[0], isIntersecting: true }]);

    // atDocumentEnd() reads scrollHeight + innerHeight, both layout-flushing.
    // Ten raw scroll events must not become ten measurements.
    for (let i = 0; i < 10; i += 1) {
      window.dispatchEvent(new Event('scroll'));
    }
    expect(raf).toHaveBeenCalledTimes(1);
  });

  it('re-evaluates the bottom fallback on resize', async () => {
    const { headings, el } = spyDoc();
    await flushMicrotasks();
    fire([{ target: headings[0], isIntersecting: true }]);
    setScrollGeometry({ scrollY: 3400, innerHeight: 600, scrollHeight: 4000 });
    window.dispatchEvent(new Event('resize'));
    expect(activeLink(el)!.textContent).toBe('Gamma');
  });

  it('ignores observer callbacks that arrive after destroy()', async () => {
    const { headings, el, destroy } = spyDoc();
    await flushMicrotasks();
    fire([{ target: headings[0], isIntersecting: true }]);

    // Capture the link nodes BEFORE teardown. destroy() calls
    // nav.replaceChildren(), so querying `el` afterwards returns null whether or
    // not the `disposed` latch works — asserting on the detached nodes is what
    // makes this test about the latch rather than about DOM emptying.
    const detached = links(el);
    expect(detached).toHaveLength(3);

    destroy();
    // The batch must actively WANT to move the marker (index 0 stops
    // intersecting, index 2 starts), otherwise a no-op resolve would pass this
    // test even with every post-destroy guard removed.
    fire([
      { target: headings[0], isIntersecting: false, top: -10 },
      { target: headings[2], isIntersecting: true },
    ]);

    // The post-destroy batch must not move the marker: index 2 never gains it,
    // and index 0 keeps the value it had at teardown. (destroy() discards the
    // nodes rather than scrubbing their attributes, so index 0 staying marked
    // is expected — what matters is that nothing MOVED.)
    expect(detached[2].hasAttribute('aria-current')).toBe(false);
    expect(detached[0].getAttribute('aria-current')).toBe('location');
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — activation / focus                               */
/* ------------------------------------------------------------------ */

describe('TableOfContents — activation', () => {
  function clickDoc() {
    const article = buildDoc([
      [2, 'Alpha'],
      [2, 'Beta'],
    ]);
    const headings = Array.from(article.querySelectorAll('h2'));
    const handle = render();
    return { article, headings, ...handle };
  }

  function click(a: HTMLAnchorElement): MouseEvent {
    const ev = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    a.dispatchEvent(ev);
    return ev;
  }

  // @codex:example pithy.ui-kit.table-of-contents
  it('moves focus to the target heading, adding tabindex only when absent', () => {
    const { headings, el } = clickDoc();
    expect(headings[1].hasAttribute('tabindex')).toBe(false);
    click(links(el)[1]);
    expect(headings[1].getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(headings[1]);
  });

  it('leaves an author-supplied tabindex untouched', () => {
    const { headings, el } = clickDoc();
    headings[0].setAttribute('tabindex', '0');
    click(links(el)[0]);
    expect(headings[0].getAttribute('tabindex')).toBe('0');
  });

  it('marks the clicked entry current immediately', () => {
    const { el } = clickDoc();
    click(links(el)[1]);
    expect(activeLink(el)!.textContent).toBe('Beta');
  });

  it('scrolls smoothly by default', () => {
    vi.stubGlobal(
      'matchMedia',
      vi
        .fn()
        .mockReturnValue({ matches: false }) as unknown as typeof matchMedia
    );
    const { headings, el } = clickDoc();
    click(links(el)[1]);
    expect(headings[1].scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'smooth' })
    );
  });

  it('jumps instantly under prefers-reduced-motion: reduce', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({ matches: true }) as unknown as typeof matchMedia
    );
    const { headings, el } = clickDoc();
    click(links(el)[1]);
    expect(headings[1].scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'auto' })
    );
    expect(headings[1].scrollIntoView).not.toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'smooth' })
    );
  });

  it('jumps instantly when smoothScroll is disabled', () => {
    vi.stubGlobal(
      'matchMedia',
      vi
        .fn()
        .mockReturnValue({ matches: false }) as unknown as typeof matchMedia
    );
    const article = buildDoc([[2, 'Alpha']]);
    const { el } = render({ smoothScroll: false });
    click(links(el)[0]);
    expect(article.querySelector('h2')!.scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'auto' })
    );
  });

  it('survives a missing matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { el } = clickDoc();
    expect(() => click(links(el)[0])).not.toThrow();
  });

  it('does not hijack modified clicks (new tab / new window)', () => {
    const { headings, el } = clickDoc();
    const ev = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
      metaKey: true,
    });
    links(el)[1].dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    expect(headings[1].scrollIntoView).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — teardown                                         */
/* ------------------------------------------------------------------ */

describe('TableOfContents — teardown', () => {
  it('disconnects the observer and removes window listeners', async () => {
    buildDoc([
      [2, 'Alpha'],
      [2, 'Beta'],
    ]);
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { destroy } = render();
    await flushMicrotasks();

    const added = addSpy.mock.calls.map(c => c[0]);
    expect(added).toContain('scroll');
    expect(added).toContain('resize');

    destroy();
    expect(mockDisconnect).toHaveBeenCalled();
    const removed = removeSpy.mock.calls.map(c => c[0]);
    for (const type of added) expect(removed).toContain(type);
  });

  it('tears down with disconnect(), never per-heading unobserve()', async () => {
    buildDoc([
      [2, 'Alpha'],
      [2, 'Beta'],
    ]);
    const { destroy } = render();
    await flushMicrotasks();
    destroy();
    // The stub deliberately exposes no `unobserve`: if the component ever
    // reached for it, teardown would throw rather than silently half-work.
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending animation frame on destroy', async () => {
    // Deferred rAF, unlike the inline stub the other tests use, so a frame is
    // genuinely left outstanding when destroy() runs.
    const cancel = vi.fn();
    let pending: FrameRequestCallback | undefined;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      pending = cb;
      return 42;
    });
    vi.stubGlobal('cancelAnimationFrame', cancel);

    buildDoc([
      [2, 'Alpha'],
      [2, 'Beta'],
    ]);
    setScrollGeometry({ scrollY: 0, innerHeight: 600, scrollHeight: 4000 });
    const { destroy } = render();
    await flushMicrotasks();

    window.dispatchEvent(new Event('scroll'));
    expect(pending).toBeTypeOf('function');

    destroy();
    expect(cancel).toHaveBeenCalledWith(42);
  });

  it('is idempotent — a second destroy() is a no-op', async () => {
    buildDoc([[2, 'Alpha']]);
    const { destroy } = render();
    await flushMicrotasks();
    destroy();
    const afterFirst = mockDisconnect.mock.calls.length;
    expect(() => destroy()).not.toThrow();
    expect(mockDisconnect.mock.calls.length).toBe(afterFirst);
  });

  it('removes only the tabindex it added', () => {
    const article = buildDoc([
      [2, 'Alpha'],
      [2, 'Beta'],
    ]);
    const headings = Array.from(article.querySelectorAll('h2'));
    headings[0].setAttribute('tabindex', '0');
    const { el, destroy } = render();
    links(el)[0].dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );
    links(el)[1].dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );
    destroy();
    expect(headings[0].getAttribute('tabindex')).toBe('0');
    expect(headings[1].hasAttribute('tabindex')).toBe(false);
  });

  it('empties its own DOM', () => {
    buildDoc([[2, 'Alpha']]);
    const { el, destroy } = render();
    destroy();
    expect(el.querySelector('ul')).toBeNull();
  });

  it('cancels the deferred observe when destroyed first', async () => {
    buildDoc([[2, 'Alpha']]);
    const { destroy } = render();
    destroy();
    await flushMicrotasks();
    expect(mockObserve).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — SSR / capability degradation                     */
/* ------------------------------------------------------------------ */

describe('TableOfContents — graceful degradation', () => {
  it('still renders links when IntersectionObserver is unavailable', () => {
    const saved = globalThis.IntersectionObserver;
    // @ts-expect-error — deliberately removing the capability
    delete globalThis.IntersectionObserver;
    try {
      buildDoc([
        [2, 'Alpha'],
        [2, 'Beta'],
      ]);
      let handle!: ReturnType<typeof render>;
      expect(() => {
        handle = render();
      }).not.toThrow();
      expect(links(handle.el)).toHaveLength(2);
      expect(() => handle.destroy()).not.toThrow();
    } finally {
      globalThis.IntersectionObserver = saved;
    }
  });

  it('clicking still works without IntersectionObserver', () => {
    const saved = globalThis.IntersectionObserver;
    // @ts-expect-error — deliberately removing the capability
    delete globalThis.IntersectionObserver;
    try {
      const article = buildDoc([[2, 'Alpha']]);
      const { el } = render();
      links(el)[0].dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true })
      );
      expect(document.activeElement).toBe(article.querySelector('h2'));
    } finally {
      globalThis.IntersectionObserver = saved;
    }
  });
});

/* ------------------------------------------------------------------ */
/*  TableOfContents — accessibility                                    */
/* ------------------------------------------------------------------ */

describe('TableOfContents — accessibility', () => {
  it('has no axe violations', async () => {
    buildDoc([
      [2, 'Alpha'],
      [3, 'Alpha One'],
      [2, 'Beta'],
    ]);
    const { container } = render();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no axe violations when empty', async () => {
    buildDoc([]);
    const { container } = render();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('uses aria-current="location", never "page"', async () => {
    const article = buildDoc([[2, 'Alpha']]);
    const { el } = render();
    await flushMicrotasks();
    fire([{ target: article.querySelector('h2')!, isIntersecting: true }]);
    expect(activeLink(el)!.getAttribute('aria-current')).toBe('location');
    expect(el.querySelector('[aria-current="page"]')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Sticky-header offset                                               */
/* ------------------------------------------------------------------ */

describe('TableOfContents — sticky header offset', () => {
  /** Publish an app-header height the way a sticky <Navbar> would. */
  function setHeaderOffset(px: number): void {
    document.documentElement.style.setProperty(
      '--app-header-offset',
      `${px}px`
    );
  }

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-header-offset');
  });

  it('treats a heading hidden behind the header as scrolled past', () => {
    // The reader cannot see a heading tucked under a 64px header, so it must
    // not be marked current. Measuring against the raw viewport top would leave
    // the marker trailing the content by the header's height on every page.
    setHeaderOffset(64);
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const { el } = render();
    const nav = el as HTMLElement;
    const [one, two] = links(nav);

    fire([
      {
        target: document.getElementById(one.hash.slice(1))!,
        isIntersecting: true,
        top: 20,
      },
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 300,
      },
    ]);

    // 'One' is at top 20 — behind the 64px header — so 'Two' is what the
    // reader is actually looking at.
    expect(activeLink(nav)?.textContent).toBe('Two');
  });

  it('keeps a heading resting exactly on the fold line current', () => {
    // Flush below the header is fully readable: an inclusive test here would
    // skip it and hand the marker to its successor.
    setHeaderOffset(64);
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const { el } = render();
    const nav = el as HTMLElement;
    const [one, two] = links(nav);

    fire([
      {
        target: document.getElementById(one.hash.slice(1))!,
        isIntersecting: true,
        top: 64,
      },
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 400,
      },
    ]);

    expect(activeLink(nav)?.textContent).toBe('One');
  });

  it('falls back to the viewport top when no header is published', () => {
    // No --app-header-offset: the fold line is 0 and behaviour is unchanged.
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const { el } = render();
    const nav = el as HTMLElement;
    const [one, two] = links(nav);

    fire([
      {
        target: document.getElementById(one.hash.slice(1))!,
        isIntersecting: true,
        top: 20,
      },
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 300,
      },
    ]);

    expect(activeLink(nav)?.textContent).toBe('One');
  });
});

/* ------------------------------------------------------------------ */
/*  Narrow-viewport disclosure                                         */
/* ------------------------------------------------------------------ */

describe('TableOfContents — narrow-viewport disclosure', () => {
  /**
   * Stub matchMedia so only the disclosure breakpoint reports `wide`.
   * prefers-reduced-motion must keep answering false, or the click tests
   * silently change scroll behaviour.
   */
  function stubViewport(wide: boolean): {
    listeners: Array<(e: MediaQueryListEvent) => void>;
    /** The live MediaQueryList the component captured — mutate to resize. */
    mql: { matches: boolean };
  } {
    const listeners: Array<(e: MediaQueryListEvent) => void> = [];
    const mql = {
      matches: wide,
      addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) =>
        listeners.push(cb),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) =>
        query.includes('min-width')
          ? mql
          : {
              matches: false,
              addEventListener: vi.fn(),
              removeEventListener: vi.fn(),
            }
      ) as unknown as typeof matchMedia
    );
    return { listeners, mql };
  }

  const disclosureOf = (nav: HTMLElement) =>
    nav.querySelector<HTMLDetailsElement>('details.ui-toc-disclosure');

  it('wraps the list in a details disclosure with the nav label', () => {
    stubViewport(false);
    buildDoc([[2, 'One']]);
    const nav = render().el as HTMLElement;

    const summary = nav.querySelector('.ui-toc-summary');
    expect(summary?.textContent).toBe('On this page');
    // The list must live INSIDE the disclosure, or collapsing hides nothing.
    expect(disclosureOf(nav)?.querySelector('.ui-toc-list')).toBeTruthy();
  });

  it('starts collapsed on a narrow viewport', () => {
    // Otherwise the reader meets a wall of links before the article.
    stubViewport(false);
    buildDoc([[2, 'One']]);
    expect(disclosureOf(render().el as HTMLElement)?.open).toBe(false);
  });

  it('starts open on a wide viewport', () => {
    // A closed <details> hides its content through UA behaviour that CSS
    // cannot reliably override, so the rail is only visible when open.
    stubViewport(true);
    buildDoc([[2, 'One']]);
    expect(disclosureOf(render().el as HTMLElement)?.open).toBe(true);
  });

  it('opens when the viewport crosses to wide', () => {
    const { listeners, mql } = stubViewport(false);
    buildDoc([[2, 'One']]);
    const nav = render().el as HTMLElement;
    expect(disclosureOf(nav)?.open).toBe(false);

    // The component captured this MediaQueryList at construction and re-reads
    // `.matches` on change, so the resize is modelled by mutating it — not by
    // re-stubbing matchMedia, which the component would never see.
    mql.matches = true;
    listeners.forEach(cb => cb({ matches: true } as MediaQueryListEvent));
    expect(disclosureOf(nav)?.open).toBe(true);
  });

  it('stays open without matchMedia', () => {
    // SSR and older engines degrade to a plain visible list, never to hidden
    // content.
    vi.stubGlobal('matchMedia', undefined);
    buildDoc([[2, 'One']]);
    expect(disclosureOf(render().el as HTMLElement)?.open).toBe(true);
  });

  it('collapses once a destination is chosen on narrow', () => {
    stubViewport(false);
    buildDoc([[2, 'One']]);
    const nav = render().el as HTMLElement;
    const details = disclosureOf(nav)!;
    details.open = true;

    links(nav)[0].dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    );
    expect(details.open).toBe(false);
  });

  it('does not collapse on a modified click', () => {
    // Cmd/ctrl-click opens elsewhere; the list must survive.
    stubViewport(false);
    buildDoc([[2, 'One']]);
    const nav = render().el as HTMLElement;
    const details = disclosureOf(nav)!;
    details.open = true;

    links(nav)[0].dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        button: 0,
        metaKey: true,
      })
    );
    expect(details.open).toBe(true);
  });

  it('does not collapse on a wide viewport', () => {
    // Collapsing the desktop rail out from under the reader would be a bug.
    stubViewport(true);
    buildDoc([[2, 'One']]);
    const nav = render().el as HTMLElement;
    const details = disclosureOf(nav)!;

    links(nav)[0].dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    );
    expect(details.open).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/*  Click pin                                                          */
/* ------------------------------------------------------------------ */

describe('TableOfContents — click pin', () => {
  /** Put the document at its end, where the bottom fallback engages. */
  function atEnd(): void {
    setScrollGeometry({ scrollY: 1000, innerHeight: 800, scrollHeight: 1800 });
  }

  it('keeps the clicked entry current at the end of the document', () => {
    // The regression: clicking any heading inside the final viewport lands at
    // maximum scroll, atDocumentEnd() fires, and the LAST entry stole the
    // marker — so the reader clicked one thing and saw another highlighted.
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
      [2, 'Three'],
    ]);
    const nav = render().el as HTMLElement;
    atEnd();

    links(nav)[0].dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    );
    window.dispatchEvent(new Event('scroll'));

    expect(activeLink(nav)?.textContent).toBe('One');
  });

  it('holds the pin against observer batches', () => {
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const nav = render().el as HTMLElement;
    const [one, two] = links(nav);

    one.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    );
    // An observer batch naming the other heading must not win.
    fire([
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 10,
      },
    ]);

    expect(activeLink(nav)?.textContent).toBe('One');
  });

  it('releases the pin on a wheel scroll', () => {
    // Released on scroll INTENT, not on scroll events: the smooth jump the
    // click itself triggers emits a stream of those and would unpin instantly.
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const nav = render().el as HTMLElement;
    const [one, two] = links(nav);

    one.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    );
    window.dispatchEvent(new Event('wheel'));
    fire([
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 10,
      },
    ]);

    expect(activeLink(nav)?.textContent).toBe('Two');
  });

  it('releases the pin on a scrolling key', () => {
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const nav = render().el as HTMLElement;
    const [one, two] = links(nav);

    one.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    );
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' }));
    fire([
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 10,
      },
    ]);

    expect(activeLink(nav)?.textContent).toBe('Two');
  });

  it('does not release the pin on a non-scrolling key', () => {
    // Tab, or typing into a field elsewhere on the page, is not a scroll.
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const nav = render().el as HTMLElement;
    const [one, two] = links(nav);

    one.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    );
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    fire([
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 10,
      },
    ]);

    expect(activeLink(nav)?.textContent).toBe('One');
  });

  it('does not pin on a modified click', () => {
    // That click opened a new tab; this page's position did not change.
    buildDoc([
      [2, 'One'],
      [2, 'Two'],
    ]);
    const nav = render().el as HTMLElement;
    const [one, two] = links(nav);

    one.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        button: 0,
        metaKey: true,
      })
    );
    fire([
      {
        target: document.getElementById(two.hash.slice(1))!,
        isIntersecting: true,
        top: 10,
      },
    ]);

    expect(activeLink(nav)?.textContent).toBe('Two');
  });
});

/* ------------------------------------------------------------------ */
/*  Disclosure click target hardening                                  */
/* ------------------------------------------------------------------ */

describe('TableOfContents — disclosure click target', () => {
  it('collapses when the event targets a text node inside the link', () => {
    // A hit-tested browser click always targets an Element (measured: clicking
    // a link's label glyphs reports the <a>). A synthetic dispatch on the text
    // node can target a Text node, where `closest` is undefined — this pins
    // that it steps up to the parent element instead of throwing.
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })) as unknown as typeof matchMedia
    );
    buildDoc([[2, 'One']]);
    const nav = render().el as HTMLElement;
    const details = nav.querySelector<HTMLDetailsElement>(
      'details.ui-toc-disclosure'
    )!;
    details.open = true;

    const textNode = links(nav)[0].firstChild!;
    expect(textNode.nodeType).toBe(Node.TEXT_NODE);
    expect(() =>
      textNode.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
      )
    ).not.toThrow();
    expect(details.open).toBe(false);
  });
});
