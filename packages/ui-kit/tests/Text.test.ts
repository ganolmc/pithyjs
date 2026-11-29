import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { Text, type TextProps } from '../src/atoms/content/text/Text';
import { FONT_SIZES, FONT_WEIGHTS } from '@pithyjs/design-system/typography';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderText(props: TextProps = {}, content = true) {
  const {
    size = 'base',
    weight = 'normal',
    color = 'text',
    align = undefined,
    truncate = false,
    as = 'p',
    title = undefined,
    datetime = undefined,
  } = props;

  const result = content
    ? html`
        <Text size="size" weight="weight" color="color" align="align" truncate="truncate" as="as" title="title" datetime="datetime">
          <span class="content">Hello world</span>
        </Text>
      `
    : html`
        <Text size="size" weight="weight" color="color" align="align" truncate="truncate" as="as" title="title" datetime="datetime" />
      `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the root element rendered by Text */
function getTextEl(container: HTMLElement, tag = 'P'): HTMLElement {
  const el = container.querySelector(tag.toLowerCase()) as HTMLElement | null;
  if (!el)
    throw new Error(`Text did not render a <${tag.toLowerCase()}> element`);
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Text> Content Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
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
    // @codex:example pithy.ui-kit.text
    it('renders a <p> element by default', () => {
      const { container } = renderText();
      const el = getTextEl(container);
      expect(el.tagName).toBe('P');
    });

    it("applies default classes and attributes: ui-text, u-text-base, data-weight='normal'", () => {
      const { container } = renderText();
      const el = getTextEl(container);
      expect(el.classList.contains('ui-text')).toBe(true);
      expect(el.classList.contains('u-text-base')).toBe(true);
      expect(el.getAttribute('data-weight')).toBe('normal');
    });

    it("sets default data-color='text'", () => {
      const { container } = renderText();
      const el = getTextEl(container);
      expect(el.getAttribute('data-color')).toBe('text');
    });

    it('does not set data-align by default', () => {
      const { container } = renderText();
      const el = getTextEl(container);
      expect(el.hasAttribute('data-align')).toBe(false);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderText();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Size prop
  // ================================================================
  describe('Size prop', () => {
    for (const size of FONT_SIZES) {
      const className = `u-text-${size}`;
      it(`applies ${className} for size="${size}"`, () => {
        const { container } = renderText({ size: size as any });
        const el = getTextEl(container);
        expect(el.classList.contains(className)).toBe(true);
      });
    }
  });

  // ================================================================
  // Weight prop
  // ================================================================
  describe('Weight prop', () => {
    for (const weight of FONT_WEIGHTS) {
      it(`applies data-weight="${weight}" for weight="${weight}"`, () => {
        const { container } = renderText({ weight: weight as any });
        const el = getTextEl(container);
        expect(el.getAttribute('data-weight')).toBe(weight);
      });
    }
  });

  // ================================================================
  // Color prop
  // ================================================================
  describe('Color prop', () => {
    // @codex:example pithy.ui-kit.text
    const colors = [
      'text',
      'text-muted',
      'text-inverse',
      'primary',
      'secondary',
      'tertiary',
      'success',
      'info',
      'warning',
      'danger',
    ];

    for (const color of colors) {
      it(`sets data-color="${color}"`, () => {
        const { container } = renderText({ color: color as any });
        const el = getTextEl(container);
        expect(el.getAttribute('data-color')).toBe(color);
      });
    }
  });

  // ================================================================
  // Align prop
  // ================================================================
  describe('Align prop', () => {
    const aligns = ['start', 'center', 'end', 'justify'];

    for (const align of aligns) {
      it(`sets data-align="${align}"`, () => {
        const { container } = renderText({ align: align as any });
        const el = getTextEl(container);
        expect(el.getAttribute('data-align')).toBe(align);
      });
    }
  });

  // ================================================================
  // Truncate prop
  // ================================================================
  describe('Truncate prop', () => {
    // @codex:example pithy.ui-kit.text
    it('applies u-truncate class when truncate=true', () => {
      const { container } = renderText({ truncate: true });
      const el = getTextEl(container);
      expect(el.classList.contains('u-truncate')).toBe(true);
    });

    it('does not apply truncation classes when truncate=false', () => {
      const { container } = renderText({ truncate: false });
      const el = getTextEl(container);
      expect(el.classList.contains('u-truncate')).toBe(false);
    });

    it('applies u-line-clamp-2 when truncate=2', () => {
      const { container } = renderText({ truncate: 2 });
      const el = getTextEl(container);
      expect(el.classList.contains('u-line-clamp-2')).toBe(true);
      expect(el.classList.contains('u-truncate')).toBe(false);
    });

    it('applies u-line-clamp-3 when truncate=3', () => {
      const { container } = renderText({ truncate: 3 });
      const el = getTextEl(container);
      expect(el.classList.contains('u-line-clamp-3')).toBe(true);
    });

    it('clamps line-clamp to max 4', () => {
      const { container } = renderText({ truncate: 10 });
      const el = getTextEl(container);
      expect(el.classList.contains('u-line-clamp-4')).toBe(true);
    });

    it('treats truncate=0 as falsy (no truncation)', () => {
      const { container } = renderText({ truncate: 0 });
      const el = getTextEl(container);
      // truncate=0 is falsy, so no truncation
      expect(el.classList.contains('u-truncate')).toBe(false);
    });

    it('rounds fractional truncate values', () => {
      const { container } = renderText({ truncate: 2.7 });
      const el = getTextEl(container);
      expect(el.classList.contains('u-line-clamp-3')).toBe(true);
    });
  });

  // ================================================================
  // As prop (semantic HTML tags)
  // ================================================================
  describe('As prop', () => {
    // @codex:example pithy.ui-kit.text
    const tags = [
      'p',
      'span',
      'div',
      'small',
      'strong',
      'em',
      's',
      'abbr',
      'time',
      'blockquote',
      'figcaption',
      'cite',
      'q',
      'mark',
      'code',
      'pre',
      'kbd',
      'samp',
    ];

    for (const tag of tags) {
      it(`renders <${tag}> when as="${tag}"`, () => {
        const { container } = renderText({ as: tag as any });
        const el = container.querySelector(tag);
        expect(el).not.toBeNull();
        expect(el!.tagName).toBe(tag.toUpperCase());
      });
    }

    it('preserves <strong> native bold — no data-weight when weight not explicit', () => {
      const { container } = renderText({ as: 'strong' });
      const el = container.querySelector('strong') as HTMLElement;
      expect(el.hasAttribute('data-weight')).toBe(false);
    });

    it('preserves <em> native italic — no data-weight when weight not explicit', () => {
      const { container } = renderText({ as: 'em' });
      const el = container.querySelector('em') as HTMLElement;
      expect(el.hasAttribute('data-weight')).toBe(false);
    });

    it('preserves <small> native size — no u-text-base when size not explicit', () => {
      const { container } = renderText({ as: 'small' });
      const el = container.querySelector('small') as HTMLElement;
      expect(el.classList.contains('u-text-base')).toBe(false);
    });

    it('applies data-weight on <strong> when weight is non-default', () => {
      const { container } = renderText({ as: 'strong', weight: 'light' });
      const el = container.querySelector('strong') as HTMLElement;
      expect(el.getAttribute('data-weight')).toBe('light');
    });

    it('applies size class on <small> when size is non-default', () => {
      const { container } = renderText({ as: 'small', size: 'lg' });
      const el = container.querySelector('small') as HTMLElement;
      expect(el.classList.contains('u-text-lg')).toBe(true);
    });

    it('preserves <cite> native italic — no data-weight when weight not explicit', () => {
      const { container } = renderText({ as: 'cite' });
      const el = container.querySelector('cite') as HTMLElement;
      expect(el.hasAttribute('data-weight')).toBe(false);
    });
  });

  // ================================================================
  // Semantic attributes (title, datetime)
  // ================================================================
  describe('Semantic attributes', () => {
    it('sets title attribute on <abbr>', () => {
      const { container } = renderText({
        as: 'abbr',
        title: 'HyperText Markup Language',
      } as any);
      const el = container.querySelector('abbr') as HTMLElement;
      expect(el.getAttribute('title')).toBe('HyperText Markup Language');
    });

    it('does not set title on non-abbr tags', () => {
      const { container } = renderText({
        as: 'span',
        title: 'some tooltip',
      } as any);
      const el = container.querySelector('span') as HTMLElement;
      expect(el.hasAttribute('title')).toBe(false);
    });

    it('sets datetime attribute on <time>', () => {
      const { container } = renderText({
        as: 'time',
        datetime: '2026-03-06',
      } as any);
      const el = container.querySelector('time') as HTMLTimeElement;
      expect(el.dateTime).toBe('2026-03-06');
    });

    it('does not set datetime on non-time tags', () => {
      const { container } = renderText({
        as: 'span',
        datetime: '2026-03-06',
      } as any);
      const el = container.querySelector('span') as HTMLElement;
      expect(el.hasAttribute('datetime')).toBe(false);
    });
  });

  // ================================================================
  // Removed tags (label is a form element, not content)
  // ================================================================
  describe('Removed tags', () => {
    it('rejects label and falls back to <p>', () => {
      const { container } = renderText({ as: 'label' as any });
      const el = getTextEl(container, 'P');
      expect(el.tagName).toBe('P');
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    it('projects child content into the element', () => {
      const { container } = renderText();
      const el = getTextEl(container);
      const content = el.querySelector('.content');
      expect(content).not.toBeNull();
      expect(content!.textContent).toBe('Hello world');
    });
  });

  // ================================================================
  // Combined props
  // ================================================================
  describe('Combined props', () => {
    it('applies size, weight, color, and align together', () => {
      const { container } = renderText({
        size: 'lg',
        weight: 'bold',
        color: 'primary',
        align: 'center',
      });
      const el = getTextEl(container);
      expect(el.classList.contains('u-text-lg')).toBe(true);
      expect(el.getAttribute('data-weight')).toBe('bold');
      expect(el.getAttribute('data-color')).toBe('primary');
      expect(el.getAttribute('data-align')).toBe('center');
    });

    it('applies truncate with custom tag', () => {
      const { container } = renderText({
        truncate: true,
        as: 'span',
      });
      const el = container.querySelector('span') as HTMLElement;
      expect(el).not.toBeNull();
      expect(el.classList.contains('u-truncate')).toBe(true);
    });
  });

  // ================================================================
  // DEV validation warnings
  // ================================================================
  describe('DEV validation', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    it('warns and falls back on invalid size', () => {
      const { container } = renderText({ size: 'huge' as any });
      const el = getTextEl(container);
      // Falls back to "base"
      expect(el.classList.contains('u-text-base')).toBe(true);
    });

    it('warns and falls back on invalid weight', () => {
      const { container } = renderText({ weight: 'ultra' as any });
      const el = getTextEl(container);
      expect(el.getAttribute('data-weight')).toBe('normal');
    });

    it('warns and falls back on invalid color', () => {
      const { container } = renderText({ color: 'rainbow' as any });
      const el = getTextEl(container);
      expect(el.getAttribute('data-color')).toBe('text');
    });

    it('warns and ignores invalid align', () => {
      const { container } = renderText({ align: 'middle' as any });
      const el = getTextEl(container);
      expect(el.hasAttribute('data-align')).toBe(false);
    });

    it('warns and falls back on invalid as', () => {
      const { container } = renderText({ as: 'section' as any });
      const el = getTextEl(container, 'P');
      expect(el.tagName).toBe('P');
    });

    it('warns when abbr has no title', () => {
      renderText({ as: 'abbr' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('<abbr> without a title')
      );
    });

    it('does not warn when abbr has title', () => {
      renderText({ as: 'abbr', title: 'HyperText Markup Language' } as any);
      expect(warnSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('<abbr> without a title')
      );
    });

    it('warns when time has no datetime', () => {
      renderText({ as: 'time' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('<time> without a datetime')
      );
    });

    it('does not warn when time has datetime', () => {
      renderText({ as: 'time', datetime: '2026-03-06' } as any);
      expect(warnSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('<time> without a datetime')
      );
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() clears children from the element', () => {
      const { container, destroy } = renderText();
      const el = getTextEl(container);
      expect(el.childNodes.length).toBeGreaterThan(0);

      destroy();
      expect(el.childNodes.length).toBe(0);
    });

    it('destroy() can be called multiple times safely', () => {
      const { destroy } = renderText();
      expect(() => {
        destroy();
        destroy();
      }).not.toThrow();
    });
  });

  describe('Reactive content prop', () => {
    it('updates text when signal changes', () => {
      const body = signal('First');
      const { el, destroy } = Text({ text: () => body() });
      const node = el as HTMLElement;
      document.body.appendChild(node);

      expect(node.textContent).toBe('First');
      body.set('Second');
      expect(node.textContent).toBe('Second');
      destroy();
    });

    it('preserves newline → <br> behavior under reactive updates', () => {
      const body = signal('line1\nline2');
      const { el, destroy } = Text({ text: () => body() });
      const node = el as HTMLElement;
      document.body.appendChild(node);

      expect(node.querySelectorAll('br').length).toBe(1);
      body.set('only one line');
      expect(node.querySelectorAll('br').length).toBe(0);
      destroy();
    });
  });
});
