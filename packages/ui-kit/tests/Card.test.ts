// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Card, type CardProps } from '../src/organisms/content/Card';
import { resetSectionIdCounter } from '../src/shared/section';
import { signal } from '@pithyjs/signals';
import type { PithyNode } from '@pithyjs/compiler';

/* ------------------------------------------------------------------ */
/*  AST helpers                                                        */
/* ------------------------------------------------------------------ */

let nodeIdCounter = 0;
function nid(prefix: string) {
  return `${prefix}-${++nodeIdCounter}`;
}

function textNode(textContent: string): PithyNode {
  return { type: 'text', textContent, nodeId: nid('t') };
}

function elNode(
  tagName: string,
  attrs: Record<string, string> = {},
  children: PithyNode[] = []
): PithyNode {
  return {
    type: 'element',
    tagName,
    nodeId: nid(tagName),
    attrs,
    children,
  } as PithyNode;
}

function slotNode(
  slotName: string,
  tagName: string,
  children: PithyNode[] = []
): PithyNode {
  return elNode(tagName, { 'data-slot': slotName }, children);
}

/* ------------------------------------------------------------------ */
/*  Mount helper                                                       */
/* ------------------------------------------------------------------ */

function renderCard(props: CardProps = {}, nodes: PithyNode[] = []) {
  const prevContext = (globalThis as any).__pithyComponentContext;
  const prevGetter = (globalThis as any).__getComponentContext;
  (globalThis as any).__pithyComponentContext = { __childAstNodes: nodes };
  try {
    const result = Card(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return { ...result, container, article: result.el };
  } finally {
    (globalThis as any).__pithyComponentContext = prevContext;
    (globalThis as any).__getComponentContext = prevGetter;
  }
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Card> Organism', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
    nodeIdCounter = 0;
    resetSectionIdCounter();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  // ================================================================
  // Basic rendering
  // ================================================================

  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.card
    it("renders a semantic <article class='ui-card'> root", () => {
      const { article } = renderCard({}, [textNode('hello')]);
      expect(article.tagName).toBe('ARTICLE');
      expect(article.classList.contains('ui-card')).toBe(true);
    });

    it('returns a { el, destroy } result', () => {
      const result = renderCard({});
      expect(result.el).toBeInstanceOf(HTMLElement);
      expect(typeof result.destroy).toBe('function');
    });

    it('defaults to variant=default, padding=md, radius=md, orientation=vertical', () => {
      const { article } = renderCard({}, [textNode('body')]);
      expect(article.dataset.variant).toBe('default');
      expect(article.dataset.padding).toBe('md');
      expect(article.dataset.radius).toBe('md');
      expect(article.dataset.orientation).toBe('vertical');
    });

    it('projects default children into a .ui-card-body wrapper', () => {
      const { article } = renderCard({}, [
        elNode('p', {}, [textNode('hello')]),
      ]);
      const body = article.querySelector('.ui-card-body');
      expect(body).toBeTruthy();
      expect(body?.querySelector('p')?.textContent).toBe('hello');
    });

    it('forwards id to the article root', () => {
      const { article } = renderCard({ id: 'my-card' }, [textNode('x')]);
      expect(article.id).toBe('my-card');
    });
  });

  // ================================================================
  // Variant
  // ================================================================

  describe('Variant', () => {
    for (const variant of [
      'default',
      'outlined',
      'elevated',
      'subtle',
      'ghost',
    ] as const) {
      it(`variant="${variant}" sets data-variant="${variant}"`, () => {
        const { article } = renderCard({ variant }, [textNode('x')]);
        expect(article.dataset.variant).toBe(variant);
      });
    }

    it('invalid variant falls back to default with a DEV warn', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { article } = renderCard({ variant: 'bogus' as any }, [
        textNode('x'),
      ]);
      expect(article.dataset.variant).toBe('default');
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  // ================================================================
  // Padding
  // ================================================================

  describe('Padding', () => {
    for (const padding of ['none', 'sm', 'md', 'lg'] as const) {
      it(`padding="${padding}" sets data-padding="${padding}"`, () => {
        const { article } = renderCard({ padding }, [textNode('x')]);
        expect(article.dataset.padding).toBe(padding);
      });
    }
  });

  // ================================================================
  // Radius
  // ================================================================

  describe('Radius', () => {
    for (const radius of ['none', 'sm', 'md', 'lg'] as const) {
      it(`radius="${radius}" sets data-radius="${radius}"`, () => {
        const { article } = renderCard({ radius }, [textNode('x')]);
        expect(article.dataset.radius).toBe(radius);
      });
    }
  });

  // ================================================================
  // Orientation + mediaAspect default
  // ================================================================

  describe('Orientation & mediaAspect', () => {
    it("orientation='horizontal' sets data-orientation='horizontal'", () => {
      const { article } = renderCard({ orientation: 'horizontal' }, [
        textNode('x'),
      ]);
      expect(article.dataset.orientation).toBe('horizontal');
    });

    it('horizontal without mediaAspect defaults the media slot to 16/9', () => {
      const { article } = renderCard({ orientation: 'horizontal' }, [
        slotNode('media', 'div'),
      ]);
      const media = article.querySelector('.ui-card-media') as HTMLElement;
      expect(media?.dataset.aspect).toBe('16/9');
    });

    it('vertical without mediaAspect leaves media aspect unset (intrinsic)', () => {
      const { article } = renderCard({}, [slotNode('media', 'div')]);
      const media = article.querySelector('.ui-card-media') as HTMLElement;
      expect(media?.dataset.aspect).toBeUndefined();
    });

    it("mediaAspect='4/3' applies data-aspect='4/3'", () => {
      const { article } = renderCard({ mediaAspect: '4/3' }, [
        slotNode('media', 'div'),
      ]);
      const media = article.querySelector('.ui-card-media') as HTMLElement;
      expect(media?.dataset.aspect).toBe('4/3');
    });

    it('invalid mediaAspect is ignored (falls back to intrinsic / horizontal default)', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { article } = renderCard({ mediaAspect: 'bogus' as any }, [
        slotNode('media', 'div'),
      ]);
      const media = article.querySelector('.ui-card-media') as HTMLElement;
      expect(media?.dataset.aspect).toBeUndefined();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  // ================================================================
  // Slots
  // ================================================================

  describe('Slots', () => {
    it('extracts media slot into .ui-card-media (first child of the layout)', () => {
      const { article } = renderCard({}, [
        slotNode('media', 'div', [textNode('image')]),
        textNode('body'),
      ]);
      const layout = article.querySelector('.ui-card-layout') as HTMLElement;
      expect(layout).toBeTruthy();
      const media = layout.querySelector('.ui-card-media');
      expect(media).toBeTruthy();
      expect(layout.firstElementChild).toBe(media);
    });

    it("extracts header slot into <header class='ui-card-header'>", () => {
      const { article } = renderCard({}, [
        slotNode('header', 'header', [elNode('h3', {}, [textNode('Title')])]),
        textNode('body'),
      ]);
      const header = article.querySelector('header.ui-card-header');
      expect(header).toBeTruthy();
      expect(header?.querySelector('h3')?.textContent).toBe('Title');
    });

    it("extracts footer slot into <footer class='ui-card-footer'>", () => {
      const { article } = renderCard({}, [
        textNode('body'),
        slotNode('footer', 'footer', [textNode('meta')]),
      ]);
      const footer = article.querySelector('footer.ui-card-footer');
      expect(footer).toBeTruthy();
      expect(footer?.textContent?.trim()).toBe('meta');
    });

    it('does not render a body wrapper when there is no default content', () => {
      const { article } = renderCard({}, [slotNode('media', 'div')]);
      expect(article.querySelector('.ui-card-body')).toBeNull();
    });

    it('does not render slot wrappers when the slot is absent', () => {
      const { article } = renderCard({}, [textNode('body only')]);
      expect(article.querySelector('.ui-card-media')).toBeNull();
      expect(article.querySelector('.ui-card-header')).toBeNull();
      expect(article.querySelector('.ui-card-footer')).toBeNull();
    });

    it('renders media + header + body + footer in order inside the layout', () => {
      const { article } = renderCard({}, [
        slotNode('header', 'header', [elNode('h3', {}, [textNode('Title')])]),
        slotNode('media', 'div'),
        elNode('p', {}, [textNode('body')]),
        slotNode('footer', 'footer', [textNode('meta')]),
      ]);
      const layout = article.querySelector('.ui-card-layout') as HTMLElement;
      const classes = Array.from(layout.children).map(c => c.className);
      expect(classes).toEqual([
        'ui-card-media',
        'ui-card-header',
        'ui-card-body',
        'ui-card-footer',
      ]);
    });
  });

  // ================================================================
  // Clickable
  // ================================================================

  describe('Clickable', () => {
    it('clickable=true + valid href renders a stretched <a.ui-card-link>', () => {
      const { article } = renderCard({ clickable: true, href: '/post/hello' }, [
        textNode('body'),
      ]);
      const link = article.querySelector('a.ui-card-link') as HTMLAnchorElement;
      expect(link).toBeTruthy();
      expect(link.getAttribute('href')).toBe('/post/hello');
      expect(article.dataset.clickable).toBe('true');
    });

    it('overlay anchor carries data-router-link so the router binds it', () => {
      const { article } = renderCard({ clickable: true, href: '/x' }, [
        textNode('body'),
      ]);
      expect(
        article.querySelector('.ui-card-link')?.hasAttribute('data-router-link')
      ).toBe(true);
    });

    it('overlay anchor uses linkLabel as aria-label when provided', () => {
      const { article } = renderCard(
        { clickable: true, href: '/x', linkLabel: 'Read the post' },
        [textNode('body')]
      );
      const overlay = article.querySelector('a.ui-card-link') as HTMLElement;
      expect(overlay.getAttribute('aria-label')).toBe('Read the post');
      expect(overlay.querySelector('.ui-card-link-label')).toBeNull();
    });

    it('overlay references heading via aria-labelledby when linkLabel is absent', () => {
      const { article } = renderCard({ clickable: true, href: '/x' }, [
        slotNode('header', 'header', [
          elNode('h3', {}, [textNode('Hello world')]),
        ]),
      ]);
      const overlay = article.querySelector('a.ui-card-link') as HTMLElement;
      const heading = article.querySelector('h3') as HTMLElement;
      expect(overlay.getAttribute('aria-labelledby')).toBe(heading.id);
      expect(heading.id).toBeTruthy();
      expect(overlay.querySelector('.ui-card-link-label')).toBeNull();
    });

    it('overlay inherits ariaLabelledBy when no heading or linkLabel is provided', () => {
      const { article } = renderCard(
        { clickable: true, href: '/x', ariaLabelledBy: 'external' },
        [textNode('body')]
      );
      const overlay = article.querySelector('a.ui-card-link') as HTMLElement;
      expect(overlay.getAttribute('aria-labelledby')).toBe('external');
      expect(overlay.querySelector('.ui-card-link-label')).toBeNull();
    });

    it('overlay uses ariaLabelledBy over heading when both present', () => {
      const { article } = renderCard(
        { clickable: true, href: '/x', ariaLabelledBy: 'custom-id' },
        [
          slotNode('header', 'header', [
            elNode('h3', {}, [textNode('Heading text')]),
          ]),
        ]
      );
      const overlay = article.querySelector('a.ui-card-link') as HTMLElement;
      expect(overlay.getAttribute('aria-labelledby')).toBe('custom-id');
    });

    it("overlay falls back to a visually-hidden 'Open' label when no heading or labels exist", () => {
      const { article } = renderCard({ clickable: true, href: '/x' }, [
        textNode('body'),
      ]);
      const overlay = article.querySelector('a.ui-card-link') as HTMLElement;
      const label = overlay.querySelector('.ui-card-link-label');
      expect(label?.textContent).toBe('Open');
      expect(overlay.hasAttribute('aria-label')).toBe(false);
      expect(overlay.hasAttribute('aria-labelledby')).toBe(false);
    });

    it('trims the href, and assigns the value it validated', () => {
      const { article } = renderCard(
        { clickable: true, href: '  \t/safe/path\n' },
        [slotNode('header', 'header', [elNode('h3', {}, [textNode('Safe')])])]
      );
      const overlay = article.querySelector(
        'a.ui-card-link'
      ) as HTMLAnchorElement;
      expect(overlay.getAttribute('href')).toBe('/safe/path');
    });

    it('keeps a padded fragment href a fragment for the router', () => {
      const { article } = renderCard(
        { clickable: true, href: ' \t#pricing ' },
        [slotNode('header', 'header', [elNode('h3', {}, [textNode('Plans')])])]
      );
      const overlay = article.querySelector(
        'a.ui-card-link'
      ) as HTMLAnchorElement;
      expect(overlay.getAttribute('href')).toBe('#pricing');
    });

    it('rejects unsafe href even when disguised with leading control chars', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { article } = renderCard(
        { clickable: true, href: '\x00javascript:alert(1)' },
        [textNode('body')]
      );
      expect(article.querySelector('.ui-card-link')).toBeNull();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    it.each([
      '/\n/evil.com',
      '/\t/evil.com',
      '/\r/evil.com',
      '/\x00/evil.com',
      '/\x1f/evil.com',
    ])('renders no overlay for %j, which sanitizes to //evil.com', href => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { article } = renderCard({ clickable: true, href }, [
        textNode('body'),
      ]);
      expect(article.querySelector('.ui-card-link')).toBeNull();
      warn.mockRestore();
    });

    it('keeps a typed protocol-relative href', () => {
      const { article } = renderCard(
        { clickable: true, href: '  //cdn.example.com/post' },
        [slotNode('header', 'header', [elNode('h3', {}, [textNode('Post')])])]
      );
      const overlay = article.querySelector(
        'a.ui-card-link'
      ) as HTMLAnchorElement;
      expect(overlay.getAttribute('href')).toBe('//cdn.example.com/post');
    });

    it('whitespace-only linkLabel is treated as unset and falls back to heading', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { article } = renderCard(
        { clickable: true, href: '/x', linkLabel: '   ' },
        [
          slotNode('header', 'header', [
            elNode('h3', {}, [textNode('Real title')]),
          ]),
        ]
      );
      const overlay = article.querySelector('a.ui-card-link') as HTMLElement;
      const heading = article.querySelector('h3') as HTMLElement;
      expect(overlay.hasAttribute('aria-label')).toBe(false);
      expect(overlay.getAttribute('aria-labelledby')).toBe(heading.id);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('linkLabel'));
      warn.mockRestore();
    });

    it('no overlay is rendered when clickable is false', () => {
      const { article } = renderCard({}, [textNode('body')]);
      expect(article.querySelector('.ui-card-link')).toBeNull();
      expect(article.dataset.clickable).toBeUndefined();
    });

    it('DEV warns + renders no overlay when clickable=true but href is missing', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { article } = renderCard({ clickable: true }, [textNode('body')]);
      expect(article.querySelector('.ui-card-link')).toBeNull();
      expect(article.dataset.clickable).toBeUndefined();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    it('DEV warns + renders no overlay when href is unsafe (javascript:)', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { article } = renderCard(
        { clickable: true, href: 'javascript:alert(1)' },
        [textNode('body')]
      );
      expect(article.querySelector('.ui-card-link')).toBeNull();
      expect(article.dataset.clickable).toBeUndefined();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    it('DEV warns when href is provided without clickable', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderCard({ href: '/x' }, [textNode('body')]);
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    it('DEV warns when an onClick prop is passed (unsupported in V0.1)', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderCard({ onClick: () => {} } as any, [textNode('body')]);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Card>] `onClick` is not supported in V0.1')
      );
      warn.mockRestore();
    });
  });

  // ================================================================
  // State — selected, disabled
  // ================================================================

  describe('State', () => {
    it("selected=true sets data-selected='true'", () => {
      const { article } = renderCard({ selected: true }, [textNode('body')]);
      expect(article.dataset.selected).toBe('true');
    });

    it("selected=true + clickable sets aria-current='true'", () => {
      const { article } = renderCard(
        { selected: true, clickable: true, href: '/x' },
        [textNode('body')]
      );
      expect(article.getAttribute('aria-current')).toBe('true');
    });

    it('selected=true WITHOUT clickable does not set aria-current (no nav context)', () => {
      const { article } = renderCard({ selected: true }, [textNode('body')]);
      expect(article.hasAttribute('aria-current')).toBe(false);
    });

    it('disabled=true sets aria-disabled, data-disabled, and the inert attribute', () => {
      const { article } = renderCard({ disabled: true }, [textNode('body')]);
      expect(article.getAttribute('aria-disabled')).toBe('true');
      expect(article.dataset.disabled).toBe('true');
      expect(article.hasAttribute('inert')).toBe(true);
    });

    it("tags non-clickable cards with focusable descendants as data-interactive='true'", () => {
      const { article } = renderCard({}, [
        slotNode('footer', 'footer', [
          elNode('button', {}, [textNode('Pick')]),
        ]),
      ]);
      expect(article.dataset.interactive).toBe('true');
      expect(article.dataset.clickable).toBeUndefined();
    });

    it('does not tag static cards (no focusable descendants)', () => {
      const { article } = renderCard({}, [
        elNode('p', {}, [textNode('Just content, no controls.')]),
      ]);
      expect(article.dataset.interactive).toBeUndefined();
    });

    it('clickable cards do not also get data-interactive (they already lift via data-clickable)', () => {
      const { article } = renderCard({ clickable: true, href: '/x' }, [
        slotNode('footer', 'footer', [
          elNode('button', {}, [textNode('Pick')]),
        ]),
      ]);
      expect(article.dataset.clickable).toBe('true');
      expect(article.dataset.interactive).toBeUndefined();
    });

    it('reactive selected: () => boolean flips data-selected + aria-current when the signal changes', () => {
      const plan = signal<'starter' | 'pro'>('starter');
      const { article } = renderCard(
        {
          clickable: true,
          href: '/x',
          selected: () => plan() === 'pro',
        },
        [textNode('body')]
      );
      // Initial: starter → not selected
      expect(article.dataset.selected).toBeUndefined();
      expect(article.hasAttribute('aria-current')).toBe(false);

      plan.set('pro');
      expect(article.dataset.selected).toBe('true');
      expect(article.getAttribute('aria-current')).toBe('true');

      plan.set('starter');
      expect(article.dataset.selected).toBeUndefined();
      expect(article.hasAttribute('aria-current')).toBe(false);
    });

    it('reactive disabled: () => boolean toggles data-disabled + inert + aria-disabled', () => {
      const locked = signal(false);
      const { article } = renderCard({ disabled: () => locked() }, [
        textNode('body'),
      ]);
      expect(article.dataset.disabled).toBeUndefined();
      expect(article.hasAttribute('inert')).toBe(false);

      locked.set(true);
      expect(article.dataset.disabled).toBe('true');
      expect(article.getAttribute('aria-disabled')).toBe('true');
      expect(article.hasAttribute('inert')).toBe(true);

      locked.set(false);
      expect(article.dataset.disabled).toBeUndefined();
      expect(article.hasAttribute('aria-disabled')).toBe(false);
      expect(article.hasAttribute('inert')).toBe(false);
    });

    it('reactive disabled suppresses aria-current even when selected is true', () => {
      const locked = signal(false);
      const { article } = renderCard(
        {
          clickable: true,
          href: '/x',
          selected: true,
          disabled: () => locked(),
        },
        [textNode('body')]
      );
      expect(article.getAttribute('aria-current')).toBe('true');
      locked.set(true);
      // Disabled card is inert — aria-current has no navigation meaning now.
      expect(article.hasAttribute('aria-current')).toBe(false);
      locked.set(false);
      expect(article.getAttribute('aria-current')).toBe('true');
    });
  });

  // ================================================================
  // Accessible name wiring
  // ================================================================

  describe('Accessible name', () => {
    it('clickable + heading in header slot auto-wires aria-labelledby', () => {
      const { article } = renderCard({ clickable: true, href: '/x' }, [
        slotNode('header', 'header', [elNode('h3', {}, [textNode('My post')])]),
      ]);
      const labelledBy = article.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      const heading = article.querySelector('h3');
      expect(heading?.id).toBe(labelledBy);
    });

    it('clickable with no heading falls back to ariaLabel', () => {
      const { article } = renderCard(
        { clickable: true, href: '/x', ariaLabel: 'Open post' },
        [textNode('body')]
      );
      expect(article.getAttribute('aria-label')).toBe('Open post');
      expect(article.hasAttribute('aria-labelledby')).toBe(false);
    });

    it('explicit ariaLabelledBy wins over auto-detection', () => {
      const { article } = renderCard(
        { clickable: true, href: '/x', ariaLabelledBy: 'external-title' },
        [
          slotNode('header', 'header', [
            elNode('h3', {}, [textNode('Auto title')]),
          ]),
        ]
      );
      expect(article.getAttribute('aria-labelledby')).toBe('external-title');
    });

    it('non-clickable card gets no landmark name (ariaLabel still applied when given)', () => {
      const { article } = renderCard({ ariaLabel: 'Neutral container' }, [
        textNode('body'),
      ]);
      expect(article.getAttribute('aria-label')).toBe('Neutral container');
      expect(article.hasAttribute('aria-labelledby')).toBe(false);
    });
  });

  // ================================================================
  // Media overlay
  // ================================================================

  describe('Media overlay', () => {
    it('mediaOverlay=true sets data-media-overlay on the article', () => {
      const { article } = renderCard({ mediaOverlay: true }, [
        slotNode('media', 'div'),
        textNode('body'),
      ]);
      expect(article.dataset.mediaOverlay).toBe('true');
    });

    it('wraps header/body/footer into a .ui-card-caption when overlay is on', () => {
      const { article } = renderCard(
        { mediaOverlay: true, eyebrow: 'Gallery' },
        [
          slotNode('media', 'div'),
          slotNode('header', 'header', [elNode('h3', {}, [textNode('Title')])]),
          elNode('p', {}, [textNode('Body')]),
          slotNode('footer', 'footer', [textNode('Meta')]),
        ]
      );
      const layout = article.querySelector('.ui-card-layout') as HTMLElement;
      const caption = layout.querySelector(
        ':scope > .ui-card-caption'
      ) as HTMLElement;
      expect(caption).toBeTruthy();
      // Media stays a sibling of the caption (not inside).
      expect(layout.querySelector(':scope > .ui-card-media')).toBeTruthy();
      // Header, body, footer live inside the caption now.
      expect(caption.querySelector('.ui-card-header')).toBeTruthy();
      expect(caption.querySelector('.ui-card-body')).toBeTruthy();
      expect(caption.querySelector('.ui-card-footer')).toBeTruthy();
    });

    it('does not render a caption wrapper when there is no non-media content', () => {
      const { article } = renderCard({ mediaOverlay: true }, [
        slotNode('media', 'div'),
      ]);
      expect(article.querySelector('.ui-card-caption')).toBeNull();
    });

    it('mediaOverlay=false keeps the standard flat layout', () => {
      const { article } = renderCard({}, [
        slotNode('media', 'div'),
        slotNode('header', 'header', [elNode('h3', {}, [textNode('T')])]),
      ]);
      expect(article.dataset.mediaOverlay).toBeUndefined();
      expect(article.querySelector('.ui-card-caption')).toBeNull();
    });
  });

  // ================================================================
  // Eyebrow
  // ================================================================

  describe('Eyebrow', () => {
    it('renders a .ui-card-eyebrow at the start of the header slot', () => {
      const { article } = renderCard({ eyebrow: 'Engineering' }, [
        slotNode('header', 'header', [
          elNode('h3', {}, [textNode('Hello world')]),
        ]),
      ]);
      const header = article.querySelector('.ui-card-header') as HTMLElement;
      expect(header.firstElementChild?.className).toBe('ui-card-eyebrow');
      expect(header.firstElementChild?.textContent).toBe('Engineering');
      // Heading is still second child.
      expect(header.children[1]?.tagName).toBe('H3');
    });

    it('creates a header slot on the fly when only eyebrow is set', () => {
      const { article } = renderCard({ eyebrow: 'Changelog' }, [
        elNode('p', {}, [textNode('body only')]),
      ]);
      const header = article.querySelector('.ui-card-header') as HTMLElement;
      expect(header).toBeTruthy();
      expect(header.querySelector('.ui-card-eyebrow')?.textContent).toBe(
        'Changelog'
      );
    });

    it('trims whitespace from eyebrow and ignores empty strings', () => {
      const { article } = renderCard({ eyebrow: '   ' }, [textNode('body')]);
      expect(article.querySelector('.ui-card-eyebrow')).toBeNull();
    });
  });

  // ================================================================
  // Destroy
  // ================================================================

  describe('Destroy', () => {
    it('destroy() empties the article', () => {
      const result = renderCard({}, [textNode('body')]);
      result.destroy();
      expect(result.article.children.length).toBe(0);
    });

    it('destroy() is idempotent', () => {
      const result = renderCard({}, [textNode('body')]);
      result.destroy();
      expect(() => result.destroy()).not.toThrow();
    });

    it('destroy() stops reactive effects (signal changes no longer update the DOM)', () => {
      const locked = signal(false);
      const result = renderCard({ disabled: () => locked() }, [
        textNode('body'),
      ]);
      result.destroy();
      locked.set(true);
      // After destroy, the article was emptied; dataset is still accessible but
      // the effect should have been disposed — no attribute flip.
      expect(result.article.dataset.disabled).toBeUndefined();
    });
  });

  // ================================================================
  // Edge cases
  // ================================================================

  describe('Edge cases', () => {
    it('renders cleanly with no child content (empty nodes array)', () => {
      const { article } = renderCard({}, []);
      expect(article.querySelector('.ui-card-body')).toBeNull();
      expect(article.querySelector('.ui-card-media')).toBeNull();
      expect(article.querySelector('.ui-card-header')).toBeNull();
      expect(article.querySelector('.ui-card-footer')).toBeNull();
      expect(article.querySelector('.ui-card-layout')).toBeTruthy();
    });

    it('when two media slots are projected, only the first is extracted', () => {
      const { article } = renderCard({}, [
        slotNode('media', 'div', [textNode('first')]),
        slotNode('media', 'div', [textNode('second')]),
        textNode('body'),
      ]);
      const medias = article.querySelectorAll('.ui-card-media');
      expect(medias.length).toBe(1);
    });

    it('disabled + clickable card renders the overlay link but is inert', () => {
      const { article } = renderCard(
        { clickable: true, href: '/x', disabled: true },
        [textNode('body')]
      );
      expect(article.querySelector('.ui-card-link')).toBeTruthy();
      expect(article.hasAttribute('inert')).toBe(true);
      expect(article.dataset.clickable).toBe('true');
      expect(article.dataset.disabled).toBe('true');
    });

    it('horizontal + mediaOverlay sets both data attributes', () => {
      const { article } = renderCard(
        { orientation: 'horizontal', mediaOverlay: true },
        [
          slotNode('media', 'div', [textNode('img')]),
          slotNode('header', 'header', [elNode('h3', {}, [textNode('Title')])]),
        ]
      );
      expect(article.dataset.orientation).toBe('horizontal');
      expect(article.dataset.mediaOverlay).toBe('true');
      expect(article.querySelector('.ui-card-caption')).toBeTruthy();
    });

    it('ariaLabelledBy works on non-clickable cards', () => {
      const { article } = renderCard({ ariaLabelledBy: 'external-id' }, [
        textNode('body'),
      ]);
      expect(article.getAttribute('aria-labelledby')).toBe('external-id');
    });

    it('overlay anchor carries data-prefetch attribute', () => {
      const { article } = renderCard({ clickable: true, href: '/x' }, [
        textNode('body'),
      ]);
      expect(
        article.querySelector('.ui-card-link')?.getAttribute('data-prefetch')
      ).toBe('none');
    });

    it('DEV warns when clickable card has no heading and no ariaLabel', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderCard({ clickable: true, href: '/x' }, [
        textNode('body only, no heading'),
      ]);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('no accessible name')
      );
      warn.mockRestore();
    });

    it('linkLabel falls back to article aria-label when no heading or ariaLabel', () => {
      const { el } = renderCard(
        { clickable: true, href: '/cmd', linkLabel: 'Open command palette' },
        [textNode('body only')]
      );
      expect(el.getAttribute('aria-label')).toBe('Open command palette');
    });

    it('ariaLabel takes precedence over linkLabel for article name', () => {
      const { el } = renderCard(
        {
          clickable: true,
          href: '/cmd',
          ariaLabel: 'Command palette card',
          linkLabel: 'Open command palette',
        },
        [textNode('body only')]
      );
      expect(el.getAttribute('aria-label')).toBe('Command palette card');
    });

    it('heading takes precedence over linkLabel for article name', () => {
      const { el } = renderCard(
        { clickable: true, href: '/x', linkLabel: 'Fallback' },
        [
          slotNode('header', 'header', [
            elNode('h3', {}, [textNode('My Heading')]),
          ]),
        ]
      );
      expect(el.hasAttribute('aria-labelledby')).toBe(true);
      expect(el.hasAttribute('aria-label')).toBe(false);
    });

    it('non-clickable card with heading auto-wires aria-labelledby', () => {
      const { article } = renderCard({}, [
        slotNode('header', 'header', [
          elNode('h3', {}, [textNode('Status card')]),
        ]),
      ]);
      const labelledBy = article.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      const heading = article.querySelector('h3');
      expect(heading?.id).toBe(labelledBy);
    });

    it('non-clickable card: ariaLabel used when no heading present', () => {
      const { article } = renderCard({ ariaLabel: 'Fallback label' }, [
        textNode('body only'),
      ]);
      expect(article.getAttribute('aria-label')).toBe('Fallback label');
      expect(article.hasAttribute('aria-labelledby')).toBe(false);
    });

    it('non-clickable card: heading takes precedence over ariaLabel', () => {
      const { article } = renderCard({ ariaLabel: 'Should be ignored' }, [
        slotNode('header', 'header', [
          elNode('h3', {}, [textNode('Heading wins')]),
        ]),
      ]);
      expect(article.hasAttribute('aria-labelledby')).toBe(true);
      expect(article.hasAttribute('aria-label')).toBe(false);
    });
  });
});
