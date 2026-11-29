import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import {
  Heading,
  type HeadingProps,
} from '../src/atoms/content/heading/Heading';
import { SIZE_CLASS } from '../src/shared/text';
import { FONT_WEIGHTS } from '@pithyjs/design-system/typography';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderHeading(props: HeadingProps = {}, content = true) {
  const {
    level = 2,
    size = undefined,
    weight = undefined,
    color = 'text',
    align = undefined,
    truncate = false,
  } = props;

  const result = content
    ? html`
        <Heading level="level" size="size" weight="weight" color="color" align="align" truncate="truncate">
          <span class="content">Hello world</span>
        </Heading>
      `
    : html`
        <Heading level="level" size="size" weight="weight" color="color" align="align" truncate="truncate" />
      `;

  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

/** Get the root heading element */
function getHeadingEl(container: HTMLElement, tag = 'H2'): HTMLElement {
  const el = container.querySelector(tag.toLowerCase()) as HTMLElement | null;
  if (!el)
    throw new Error(`Heading did not render a <${tag.toLowerCase()}> element`);
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Heading> Content Component', () => {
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
    // @codex:example pithy.ui-kit.heading
    it('renders an <h2> element by default', () => {
      const { container } = renderHeading();
      const el = getHeadingEl(container);
      expect(el.tagName).toBe('H2');
    });

    it('applies ui-heading class', () => {
      const { container } = renderHeading();
      const el = getHeadingEl(container);
      expect(el.classList.contains('ui-heading')).toBe(true);
    });

    it('does not apply any size class by default (uses native heading size)', () => {
      const { container } = renderHeading();
      const el = getHeadingEl(container);
      // No u-text-* class should be present
      const classes = Array.from(el.classList);
      const hasSizeClass = classes.some(c => c.startsWith('u-text-'));
      expect(hasSizeClass).toBe(false);
    });

    it('does not apply data-weight by default (uses native heading weight)', () => {
      const { container } = renderHeading();
      const el = getHeadingEl(container);
      expect(el.hasAttribute('data-weight')).toBe(false);
    });

    it("sets default data-color='text'", () => {
      const { container } = renderHeading();
      const el = getHeadingEl(container);
      expect(el.getAttribute('data-color')).toBe('text');
    });

    it('does not set data-align by default', () => {
      const { container } = renderHeading();
      const el = getHeadingEl(container);
      expect(el.hasAttribute('data-align')).toBe(false);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = renderHeading();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Level prop
  // ================================================================
  describe('Level prop', () => {
    // @codex:example pithy.ui-kit.heading
    for (let level = 1; level <= 6; level++) {
      it(`renders <h${level}> for level=${level}`, () => {
        const { container } = renderHeading({ level: level as any });
        const tag = `H${level}`;
        const el = getHeadingEl(container, tag);
        expect(el.tagName).toBe(tag);
      });
    }

    it('clamps level 0 to h1', () => {
      const { container } = renderHeading({ level: 0 as any });
      const el = getHeadingEl(container, 'H1');
      expect(el.tagName).toBe('H1');
    });

    it('clamps level 7 to h6', () => {
      const { container } = renderHeading({ level: 7 as any });
      const el = getHeadingEl(container, 'H6');
      expect(el.tagName).toBe('H6');
    });

    it('clamps negative level to h1', () => {
      const { container } = renderHeading({ level: -3 as any });
      const el = getHeadingEl(container, 'H1');
      expect(el.tagName).toBe('H1');
    });

    it('rounds fractional level', () => {
      const { container } = renderHeading({ level: 3.7 as any });
      const el = getHeadingEl(container, 'H4');
      expect(el.tagName).toBe('H4');
    });
  });

  // ================================================================
  // Size prop (override)
  // ================================================================
  describe('Size prop', () => {
    for (const [size, className] of Object.entries(SIZE_CLASS)) {
      it(`applies ${className} for size="${size}"`, () => {
        const { container } = renderHeading({ size: size as any });
        const el = getHeadingEl(container);
        expect(el.classList.contains(className)).toBe(true);
      });
    }

    it('does not add size class when size is undefined', () => {
      const { container } = renderHeading({ size: undefined });
      const el = getHeadingEl(container);
      const classes = Array.from(el.classList);
      expect(classes.some(c => c.startsWith('u-text-'))).toBe(false);
    });
  });

  // ================================================================
  // Weight prop (override)
  // ================================================================
  describe('Weight prop', () => {
    for (const weight of FONT_WEIGHTS) {
      it(`applies data-weight="${weight}" for weight="${weight}"`, () => {
        const { container } = renderHeading({ weight: weight as any });
        const el = getHeadingEl(container);
        expect(el.getAttribute('data-weight')).toBe(weight);
      });
    }

    it('does not add data-weight when weight is undefined', () => {
      const { container } = renderHeading({ weight: undefined });
      const el = getHeadingEl(container);
      expect(el.hasAttribute('data-weight')).toBe(false);
    });
  });

  // ================================================================
  // Color prop
  // ================================================================
  describe('Color prop', () => {
    // @codex:example pithy.ui-kit.heading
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
        const { container } = renderHeading({ color: color as any });
        const el = getHeadingEl(container);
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
        const { container } = renderHeading({ align: align as any });
        const el = getHeadingEl(container);
        expect(el.getAttribute('data-align')).toBe(align);
      });
    }
  });

  // ================================================================
  // Truncate prop
  // ================================================================
  describe('Truncate prop', () => {
    // @codex:example pithy.ui-kit.heading
    it('applies u-truncate class when truncate=true', () => {
      const { container } = renderHeading({ truncate: true });
      const el = getHeadingEl(container);
      expect(el.classList.contains('u-truncate')).toBe(true);
    });

    it('does not apply truncation classes when truncate=false', () => {
      const { container } = renderHeading({ truncate: false });
      const el = getHeadingEl(container);
      expect(el.classList.contains('u-truncate')).toBe(false);
    });

    it('applies u-line-clamp-2 when truncate=2', () => {
      const { container } = renderHeading({ truncate: 2 });
      const el = getHeadingEl(container);
      expect(el.classList.contains('u-line-clamp-2')).toBe(true);
      expect(el.classList.contains('u-truncate')).toBe(false);
    });

    it('clamps line-clamp to max 4', () => {
      const { container } = renderHeading({ truncate: 10 });
      const el = getHeadingEl(container);
      expect(el.classList.contains('u-line-clamp-4')).toBe(true);
    });

    it('rounds fractional truncate values', () => {
      const { container } = renderHeading({ truncate: 2.7 });
      const el = getHeadingEl(container);
      expect(el.classList.contains('u-line-clamp-3')).toBe(true);
    });

    it('treats truncate=0 as falsy (no truncation)', () => {
      const { container } = renderHeading({ truncate: 0 });
      const el = getHeadingEl(container);
      expect(el.classList.contains('u-truncate')).toBe(false);
      const classes = Array.from(el.classList);
      expect(classes.some(c => c.startsWith('u-line-clamp-'))).toBe(false);
    });
  });

  // ================================================================
  // Semantic HTML (a11y)
  // ================================================================
  describe('Semantic HTML', () => {
    it('uses native heading elements (no role attribute needed)', () => {
      const { container } = renderHeading({ level: 1 });
      const el = getHeadingEl(container, 'H1');
      // Native <h1> already has implicit role="heading" — adding role would be redundant
      expect(el.hasAttribute('role')).toBe(false);
    });

    it('renders empty heading without errors', () => {
      const { container } = renderHeading({}, false);
      const el = getHeadingEl(container);
      expect(el.tagName).toBe('H2');
    });
  });

  // ================================================================
  // Content projection
  // ================================================================
  describe('Content projection', () => {
    it('projects child content into the element', () => {
      const { container } = renderHeading();
      const el = getHeadingEl(container);
      const content = el.querySelector('.content');
      expect(content).not.toBeNull();
      expect(content!.textContent).toBe('Hello world');
    });
  });

  // ================================================================
  // Combined props
  // ================================================================
  describe('Combined props', () => {
    it('applies level, size, weight, color, and align together', () => {
      const { container } = renderHeading({
        level: 1,
        size: '4xl',
        weight: 'bold',
        color: 'primary',
        align: 'center',
      });
      const el = getHeadingEl(container, 'H1');
      expect(el.classList.contains('u-text-4xl')).toBe(true);
      expect(el.getAttribute('data-weight')).toBe('bold');
      expect(el.getAttribute('data-color')).toBe('primary');
      expect(el.getAttribute('data-align')).toBe('center');
    });

    it('applies truncate with custom level', () => {
      const { container } = renderHeading({
        level: 3,
        truncate: true,
      });
      const el = getHeadingEl(container, 'H3');
      expect(el.classList.contains('u-truncate')).toBe(true);
    });

    it('size override works independently of level', () => {
      const { container } = renderHeading({ level: 6, size: '3xl' });
      const el = getHeadingEl(container, 'H6');
      expect(el.classList.contains('u-text-3xl')).toBe(true);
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

    it('warns on invalid level and clamps', () => {
      const { container } = renderHeading({ level: 0 as any });
      const el = getHeadingEl(container, 'H1');
      expect(el.tagName).toBe('H1');
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid level')
      );
    });

    it('warns and ignores invalid size', () => {
      const { container } = renderHeading({ size: 'huge' as any });
      const el = getHeadingEl(container);
      const classes = Array.from(el.classList);
      expect(classes.some(c => c.startsWith('u-text-'))).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid size')
      );
    });

    it('warns and ignores invalid weight', () => {
      const { container } = renderHeading({ weight: 'ultra' as any });
      const el = getHeadingEl(container);
      expect(el.hasAttribute('data-weight')).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid weight')
      );
    });

    it('warns and falls back on invalid color', () => {
      const { container } = renderHeading({ color: 'rainbow' as any });
      const el = getHeadingEl(container);
      expect(el.getAttribute('data-color')).toBe('text');
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid color')
      );
    });

    it('warns and ignores invalid align', () => {
      const { container } = renderHeading({ align: 'middle' as any });
      const el = getHeadingEl(container);
      expect(el.hasAttribute('data-align')).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid align')
      );
    });

    it('does not warn for valid props', () => {
      renderHeading({
        level: 3,
        size: 'xl',
        weight: 'bold',
        color: 'primary',
        align: 'center',
      });
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() clears children from the element', () => {
      const { container, destroy } = renderHeading();
      const el = getHeadingEl(container);
      expect(el.childNodes.length).toBeGreaterThan(0);

      destroy();
      expect(el.childNodes.length).toBe(0);
    });

    it('destroy() can be called multiple times safely', () => {
      const { destroy } = renderHeading();
      expect(() => {
        destroy();
        destroy();
      }).not.toThrow();
    });
  });

  describe('Reactive content prop', () => {
    it('updates text when text signal changes', () => {
      const title = signal('Hello');
      const { el, destroy } = Heading({ text: () => title() });
      const heading = el as HTMLElement;
      document.body.appendChild(heading);

      expect(heading.textContent).toBe('Hello');
      title.set('World');
      expect(heading.textContent).toBe('World');
      destroy();
    });
  });
});
